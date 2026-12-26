// SPDX-License-Identifier: AGPL-3.0-only
// macOS Foundation integration test only. No EventKit, Contacts, Apple ID, saved
// passwords or live accounts. The Python launcher creates the loopback fixture.
import Foundation

struct Fixture: Decodable {
    let url: URL
    let user: String
    let password: String
}

struct Entry: Codable {
    let id: String
    let tag: String
    let title: String
    let completed: Bool?
    let due: String?
}

struct Mismatch: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

func check(_ condition: Bool, _ label: String) throws {
    if !condition { throw Mismatch(label) }
}

final class Loopback: NSObject, URLSessionTaskDelegate {
    let fixture: Fixture
    init(_ fixture: Fixture) { self.fixture = fixture }

    func allowed(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.scheme == "http" && url.host == "127.0.0.1" &&
            url.port == fixture.url.port && url.user == nil && url.password == nil
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(allowed(request.url) ? request : nil)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        let space = challenge.protectionSpace
        guard space.authenticationMethod == NSURLAuthenticationMethodHTTPBasic,
              !space.isProxy(), space.host == "127.0.0.1", space.port == fixture.url.port,
              challenge.previousFailureCount == 0 else {
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }
        completionHandler(.useCredential, URLCredential(user: fixture.user, password: fixture.password, persistence: .none))
    }
}

func run() async throws {
    let fixture = try JSONDecoder().decode(Fixture.self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
    let delegate = Loopback(fixture)
    try check(delegate.allowed(fixture.url) && fixture.url.port != nil, "Loopback connections only")
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.urlCredentialStorage = nil
    config.httpCookieStorage = nil
    config.connectionProxyDictionary = [:]
    config.timeoutIntervalForRequest = 8
    let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
    defer { session.invalidateAndCancel() }

    func request(_ method: String, _ path: String, status: Int = 207, body: String? = nil,
                 format: String = "application/xml", headers: [String:String] = [:]) async throws -> Data {
        guard let url = URL(string: path, relativeTo: fixture.url)?.absoluteURL, delegate.allowed(url)
        else { throw Mismatch("Invalid fixture path") }
        var req = URLRequest(url: url)
        req.httpMethod = method
        for (key, value) in headers { req.setValue(value, forHTTPHeaderField: key) }
        if let body {
            req.httpBody = Data(body.utf8)
            req.setValue(format + "; charset=utf-8", forHTTPHeaderField: "Content-Type")
        }
        let (data, reply) = try await session.data(for: req)
        guard let http = reply as? HTTPURLResponse else { throw Mismatch("Expected HTTP") }
        try check(http.statusCode == status, "\(method) \(path) expected \(status), got \(http.statusCode)")
        if method == "OPTIONS" {
            try check(http.value(forHTTPHeaderField: "DAV")?.contains("calendar-access") == true, "No calendar access")
        }
        return data
    }

    let ns = #"xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:A="urn:ietf:params:xml:ns:carddav""#
    func results(_ data: Data, _ name: String, inPath: String? = nil) throws -> [String] {
        let doc = try XMLDocument(data: data, options: [.nodeLoadExternalEntitiesNever])
        let scope = inPath.map { "//*[local-name()='response'][*[local-name()='href' and text()='\($0)']]" } ?? ""
        return try doc.nodes(forXPath: scope + "//*[local-name()='\(name)']").compactMap { $0.stringValue }
    }
    func props(_ path: String, _ fields: String, depth: Int = 0) async throws -> Data {
        try await request("PROPFIND", path, body: "<D:propfind \(ns)><D:prop>\(fields)</D:prop></D:propfind>",
                          headers: ["Depth": String(depth)])
    }
    func changes(_ path: String, _ token: String = "") async throws -> Data {
        let body = "<D:sync-collection \(ns)><D:sync-token>\(token)</D:sync-token><D:sync-level>1</D:sync-level>" +
            "<D:prop><D:getetag/></D:prop></D:sync-collection>"
        return try await request("REPORT", path, body: body, headers: ["Depth": "0"])
    }
    _ = try await request("OPTIONS", "/", status: 204)
    let root = try await props("/", "<D:current-user-principal/>")
    try check(try results(root, "current-user-principal") == ["/dav/"], "Bare hostname discovery failed")
    for kind in ["calendar", "reminders", "contacts"] {
        let reminders = kind == "reminders", calendar = kind != "contacts"
        let service = calendar ? "caldav" : "carddav"
        let collection = calendar ? "calendar" : "addressbook"
        let home = calendar ? "/dav/calendar/" : "/dav/contacts/"
        let target = home + (reminders ? "reminders/" : "default/")
        let first = try await props("/.well-known/" + service, "<D:current-user-principal/>")
        let principals = try results(first, "current-user-principal")
        try check(principals == ["/dav/"], "Unexpected principal")
        let second = try await props(principals[0], "<C:calendar-home-set/><A:addressbook-home-set/>")
        try check(try results(second, collection + "-home-set") == [home], "Unexpected home")
        let list = try await props(home, "<D:resourcetype/><D:current-user-privilege-set/><D:displayname/><D:sync-token/><C:supported-calendar-component-set/>", depth: 1)
        try check(try results(list, collection, inPath: target).count == 1, "Default collection missing")
        if calendar {
            let xml = try XMLDocument(data: list, options: [.nodeLoadExternalEntitiesNever])
            let path = "//*[local-name()='response'][*[local-name()='href' and text()='\(target)']]"
            let components = try xml.nodes(forXPath: path + "//*[local-name()='comp']/@name").compactMap { $0.stringValue }
            try check(components == [reminders ? "VTODO" : "VEVENT"], "Incorrect advertised calendar component")
        }
        for field in ["read", "write", "write-properties", "bind", "unbind"] {
            try check(try !results(list, field, inPath: target).isEmpty, "Missing " + field)
        }
        let propertyBody = "<D:propertyupdate \(ns)><D:set><D:prop><D:displayname>Client test</D:displayname>" +
            "</D:prop></D:set></D:propertyupdate>"
        _ = try await request("PROPPATCH", target, body: propertyBody)
        let updatedName = try await props(target, "<D:displayname/>")
        try check(try results(updatedName, "displayname") == ["Client test"], "Collection edit missing")
        let initial = try await changes(target)
        guard let token = try results(initial, "sync-token").first, !token.isEmpty else { throw Mismatch("No sync token") }
        try check(try results(initial, "response").isEmpty, "Nonempty fixture")
        print("\(service) \(kind) discovery, Basic challenge, privileges and empty sync passed")

        let resource = target + (calendar ? "portable.ics" : "portable.vcf")
        let contents = reminders
            ? ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Test//DAV//EN","BEGIN:VTODO","UID:task",
               "DTSTAMP:20261225T150000Z","DUE;VALUE=DATE:20261226","SUMMARY:Sample","STATUS:NEEDS-ACTION",
               "BEGIN:VALARM","ACTION:DISPLAY","TRIGGER:-PT15M","DESCRIPTION:Original alert","END:VALARM",
               "END:VTODO","END:VCALENDAR"]
            : calendar
            ? ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Test//DAV//EN","BEGIN:VEVENT","UID:portable",
               "DTSTAMP:20261225T150000Z","DTSTART:20261226T080000Z","DTEND:20261226T090000Z",
               "SUMMARY:Sample","END:VEVENT","END:VCALENDAR"]
            : ["BEGIN:VCARD","VERSION:3.0","UID:portable","FN:Sample","N:Sample;;;;","END:VCARD"]
        _ = try await request("PUT", resource, status: 201, body: (contents + [""]).joined(separator:"\r\n"),
                              format: calendar ? "text/calendar" : "text/vcard", headers: ["If-None-Match":"*"])
        let resourceInfo = try await props(resource, "<D:current-user-privilege-set/>")
        try check(try !results(resourceInfo, "write-content", inPath: resource).isEmpty, "Resource not writable")
        let legacy = "<D:sync-collection \(ns)><D:sync-token>\(token)</D:sync-token><D:prop><D:getetag/></D:prop></D:sync-collection>"
        let older = try await request("REPORT", target, body: legacy, headers: ["Depth": "1"])
        try check(try results(older, "getetag", inPath: resource).count == 1, "Older sync client missed update")
        let update = try await changes(target, token)
        guard let nextToken = try results(update, "sync-token").first, nextToken != token,
              let tag = try results(update, "getetag", inPath: resource).first else { throw Mismatch("Missing change") }
        let payload = try await request("GET", "/__dashboard?kind=" + kind, status: 200)
        let rows = try JSONDecoder().decode([Entry].self, from: payload)
        try check(rows.count == 1 && rows[0].title == "Sample" && rows[0].tag == tag, "Client edit missing")
        var edit: [String:Any] = ["action":"update", "id":rows[0].id, "tag":tag, "title":"Updated"]
        if reminders {
            try check(rows[0].completed == false && rows[0].due == "20261226", "New reminder state missing")
            edit["completed"] = true
        }
        let json = String(decoding: try JSONSerialization.data(withJSONObject: edit), as: UTF8.self)
        let saved = try await request("POST", "/__save?kind=" + kind, status: 200, body: json, format: "application/json")
        try check(String(decoding: saved, as: UTF8.self) == "204", "Dashboard save failed")
        let data = try await request("GET", resource, status: 200)
        try check(String(decoding: data, as: UTF8.self).contains(calendar ? "SUMMARY:Updated" : "FN:Updated"), "Lost update")
        if reminders {
            let document = String(decoding: data, as: UTF8.self)
            for field in ["STATUS:COMPLETED","COMPLETED:","PERCENT-COMPLETE:100","UID:task","DESCRIPTION:Original alert"] {
                try check(document.contains(field), "Task completion missing or alarm lost")
            }
            let appointments = try await request("GET", "/__dashboard?kind=calendar", status: 200)
            try check(try JSONDecoder().decode([Entry].self, from: appointments).isEmpty, "Task appeared in appointments")
        }
        let edited = try await changes(target, nextToken)
        guard let latest = try results(edited, "getetag", inPath: resource).first, latest != tag,
              let after = try results(edited, "sync-token").first else { throw Mismatch("No dashboard edit token") }
        _ = try await request("DELETE", resource, status: 412, headers: ["If-Match":tag])
        _ = try await request("DELETE", resource, status: 204, headers: ["If-Match":latest])
        let removal = try await changes(target, after)
        try check(try results(removal, "status", inPath: resource).contains { $0.contains("404") }, "Missing deletion")
        print("\(service) \(kind) two-way changes, stale edit protection and deletion sync passed")
    }
}

do {
    try await run()
} catch {
    // Network errors may include request details. Only log local assertions.
    print("FAILED:", (error as? Mismatch)?.description ?? String(describing: type(of:error)))
    exit(1)
}
