import os
import pathlib
import re
import shutil
import stat
import sys
import zipfile

assert len(sys.argv) == 3

archive_path = pathlib.Path(sys.argv[1])
destination = pathlib.Path(sys.argv[2])

assert not destination.exists()
assert not destination.is_symlink()

MiB = 1024 * 1024

assert archive_path.stat().st_size <= 1040 * MiB

with zipfile.ZipFile(archive_path) as archive:

    entries = archive.infolist()

    assert 0 < len(entries) <= 10000

    total = 0
    observed = set()

    for item in entries:

        name = item.filename.rstrip("/")
        parts = name.split("/")

        assert len(name) <= 512
        assert 1 <= len(parts) <= 8

        assert all(
            re.fullmatch(r"[A-Za-z0-9._-]+", part)
            and part not in {".", ".."}
            for part in parts
        )

        assert name.casefold() not in observed
        observed.add(name.casefold())

        mode = item.external_attr >> 16
        kind = stat.S_IFMT(mode)

        assert kind in {
            0, stat.S_IFREG, stat.S_IFDIR
        }, "Special archive entry refused"

        assert not item.flag_bits & 1

        assert item.file_size <= 128 * MiB

        total += item.file_size

        assert total <= 1040 * MiB

    destination.mkdir(mode=0o700)

    try:
        for item in entries:

            path = destination.joinpath(
                *item.filename.rstrip("/").split("/")
            )

            if item.is_dir():
                path.mkdir(
                    parents=True,
                    exist_ok=True,
                    mode=0o700
                )
                continue

            path.parent.mkdir(
                parents=True,
                exist_ok=True,
                mode=0o700
            )

            with archive.open(item) as source:
                with path.open("xb") as target:

                    remaining = item.file_size

                    while remaining:
                        data = source.read(
                            min(MiB, remaining)
                        )

                        assert data

                        target.write(data)

                        remaining -= len(data)

                    assert not source.read(1)

                    target.flush()
                    os.fsync(target.fileno())

            assert path.stat().st_size == item.file_size

    except BaseException:
        shutil.rmtree(destination)
        raise

print("Bounded archive extraction passed.")
print("Entries:", len(entries))
print("Uncompressed bytes:", total)
