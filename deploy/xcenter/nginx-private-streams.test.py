#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise the ID proxy with synthetic bytes and no writable body or proxy spool."""
import http.client
import http.server
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import unittest


PAYLOAD = bytes(range(256)) * 12288  # exactly the three MiB request envelope
DOWNLOAD = PAYLOAD * 2


class Origin(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Length", str(len(DOWNLOAD)))
        self.end_headers()
        self.wfile.write(DOWNLOAD)

    def do_PUT(self):
        # Buffered uploads are passed to the origin with a validated length.
        body = self.rfile.read(int(self.headers["Content-Length"]))
        self.send_response(204 if body == PAYLOAD else 400)
        self.end_headers()


def local_config(folder, origin_port, port):
    # Reuse real locations and maps, removing only the public listener, TLS,
    # system paths and real upstream. A single busy upload exercises the limits.
    site = Path(__file__).with_name("id.xcenter.it.conf").read_text()
    head, redirect, tls = site.split("\nserver {")
    assert "access_log off;" in redirect and "access_log off;" in tls
    assert "client_body_temp_path /run/nginx-xcenter-id-body;" in tls
    assert "limit_conn xid_body_total 80;" in tls and "limit_conn xid_body_per_ip 32;" in tls
    tls = tls.replace("listen 443 ssl;", f"listen 127.0.0.1:{port};")
    tls = re.sub(r"^ +ssl_.*\n", "", tls, flags=re.MULTILINE)
    tls = tls.replace("/var/log/nginx/xcenter-id-error.log crit", "stderr warn")
    tls = tls.replace("/run/nginx-xcenter-id-body", str(folder / "body"))
    tls = re.sub(r"http://127\.0\.0\.1:\d+", f"http://127.0.0.1:{origin_port}", tls)
    tls = tls.replace("limit_conn xid_body_per_ip 32;", "limit_conn xid_body_per_ip 1;")
    return f"""
pid {folder}/test.pid;
error_log stderr warn;
daemon off;
master_process off;
events {{ worker_connections 128; }}
http {{
    access_log off;
    client_body_temp_path {folder}/body;
    proxy_temp_path {folder}/proxy;
    fastcgi_temp_path {folder}/fcgi;
    scgi_temp_path {folder}/scgi;
    uwsgi_temp_path {folder}/uwsgi;
    {head}
    server {{{tls}
}}
"""


class PrivateStreams(unittest.TestCase):
    def setUp(self):
        nginx = shutil.which("nginx") or "/usr/sbin/nginx"
        self.assertTrue(Path(nginx).is_file(), "Requires a host with nginx already available")
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        folder = Path(scratch.name)
        for name in ("proxy", "body"):
            path = folder / name
            path.mkdir(mode=0o500)
            self.addCleanup(path.chmod, 0o700)
        self.log = (folder / "test.log").open("w+")
        self.addCleanup(self.log.close)
        origin = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Origin)
        self.addCleanup(origin.server_close)
        threading.Thread(target=origin.serve_forever, daemon=True).start()
        self.addCleanup(origin.shutdown)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        configuration = folder / "test.conf"
        configuration.write_text(local_config(folder, origin.server_port, self.port))
        self.proxy = subprocess.Popen(
            [nginx, "-p", scratch.name, "-c", str(configuration), "-e", "stderr"],
            stdout=subprocess.DEVNULL, stderr=self.log)
        self.addCleanup(self.stop)
        for _ in range(150):
            if self.proxy.poll() is not None:
                self.fail(self.events())
            try:
                with socket.create_connection(("127.0.0.1", self.port), timeout=1):
                    return
            except OSError:
                time.sleep(.02)
        self.fail("proxy startup timed out")

    def events(self):
        self.log.seek(0)
        return self.log.read()

    def stop(self):
        if self.proxy.poll() is None:
            self.proxy.terminate()
            self.proxy.wait(timeout=5)

    def connection(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        self.addCleanup(connection.close)
        return connection

    def test_spooling_and_backpressure(self):
        for path in ("/account/files/uploads", "/dav/calendar/test/event.ics"):
            for chunked in (False, True):
                client = self.connection()
                body = (PAYLOAD[i:i+65536] for i in range(0, len(PAYLOAD), 65536)) if chunked else PAYLOAD
                client.request("PUT", path, body=body, encode_chunked=chunked)
                self.assertEqual(client.getresponse().status, 204, self.events())
                client.close()
            client = self.connection()
            client.request("GET", path)
            response = client.getresponse()
            time.sleep(.09)  # let the synthetic origin get well ahead of the client
            self.assertEqual(response.read(), DOWNLOAD)
            client.close()
        self.assertNotIn("temporary file", self.events())

    def test_upload_limits_leave_reads_and_small_requests_available(self):
        for header in (f"Content-Length: {len(PAYLOAD)}", "Transfer-Encoding: chunked"):
            busy = self.connection()
            busy.connect()
            busy.send(f"PUT /account/files/uploads HTTP/1.1\r\nHost: id.xcenter.it\r\n{header}\r\n\r\n".encode())
            time.sleep(.04)
            for path, body, expected in (("/account/files/uploads", "x"*15000, 429),
                                         ("/dav/test", "tiny", 400),
                                         ("/account/files", None, 200)):
                client = self.connection()
                client.request("GET" if body is None else "PUT", path, body)
                reply = client.getresponse()
                self.assertEqual(reply.status, expected, self.events())
                reply.read()
                client.close()
            busy.close()
            time.sleep(.04)
        large = self.connection()
        large.putrequest("PUT", "/account/files/uploads")
        large.putheader("Content-Length", str(len(PAYLOAD)+1))
        large.endheaders()
        self.assertEqual(large.getresponse().status, 413)


if __name__ == "__main__":
    unittest.main()
