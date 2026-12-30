// SPDX-License-Identifier: AGPL-3.0-only
// Only the separately trusted native manager can construct a channel. Keep
// its credential out of URLs, general web sessions, logs, and view models.
import Foundation

enum VaultEndpoint: String {
    case storeObject = "object", listDocuments = "list-documents", readObject = "read-object", removeDocument = "remove-document"
    var maxReply: Int { self == .readObject ? 134 * 1024 : 32768 }
    case redeem, closeSession = "close"
    case status = "review-state", initialize
    case pair = "request-device", receive = "receive-device", claim
    case approve, decline, prepareRemoval = "prepare-revoke", remove = "revoke-device"
    case prepareRecovery = "prepare-recovery", recover = "recover-device"
}

protocol VaultChannel: AnyObject {
    var issuer: String { get }
    var account: String { get }
    func check() throws
    func post(_ action: VaultEndpoint, body: Data) throws -> Data
    func close()
}

extension VaultChannel {
    func call<T: Encodable, U: Decodable>(_ action: VaultEndpoint, _ input: T, _: U.Type) throws -> U {
        try check()
        let body = try JSONEncoder().encode(input)
        try ensure(body.count <= (action == .storeObject ? 134 * 1024 : 8192), .malformed)
        let data = try post(action, body: body)
        try check()
        try ensure(!data.isEmpty && data.count <= action.maxReply, .malformed)
        return try JSONDecoder().decode(U.self, from: data)
    }
}

// One request per delegate. All mutations are on the session's serial
// delegate queue. The worker takes the reply only after completion.
private final class VaultReply: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    private let limit: Int
    init(limit: Int) { self.limit = limit }
    private var bytes = Data()
    private var accepted = false
    private var status = 0
    private var complete = false
    private let done = DispatchSemaphore(value: 0)

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping @Sendable (URLSession.ResponseDisposition) -> Void) {
        status = (response as? HTTPURLResponse)?.statusCode ?? 0
        accepted = response.url == dataTask.originalRequest?.url && [200, 201].contains(status)
            && response.mimeType == "application/json" && response.expectedContentLength <= Int64(limit)
        completionHandler(accepted ? .allow : .cancel)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard accepted && bytes.count + data.count <= limit else {
            accepted = false
            dataTask.cancel()
            return
        }
        bytes.append(data)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        complete = accepted && error == nil
        done.signal()
    }

    func receive(_ endpoint: VaultEndpoint, _ active: () throws -> Void) throws -> Data {
        while done.wait(timeout: .now() + .milliseconds(150)) != .success { try active() }
        try active()
        if status == 404 && endpoint == .receive { throw VaultFailure.missing }
        if status == 401 || status == 403 { throw VaultFailure.denied }
        if status == 409 { throw VaultFailure.changed }
        try ensure(complete, .unavailable)
        return bytes
    }
}

final class AppleVaultChannel: VaultChannel, @unchecked Sendable {
    let issuer, account: String
    private let lock = NSLock()
    private var credential: String?
    private let expires = ContinuousClock.now.advanced(by: .seconds(240))
    private let active: @Sendable () -> Bool

    // issuer is supplied by the signed host, never by a link, script, QR,
    // push notification or developer URL. The native account session must
    // have just been confirmed for that issuer and owner.
    init(issuer: String, owner: String, token: String, active: @escaping @Sendable () -> Bool) throws {
        try VaultBinding.validate(issuer: issuer)
        try ensure(!owner.isEmpty && owner.utf8.count <= 128)
        _ = try Data(wire: token, count: 32)
        self.issuer = issuer
        account = digest(try wireJSON(["vault-account-v1", owner]))
        self.active = active
        credential = token
    }

    var isOpen: Bool { lock.withLock { credential != nil } }

    func check() throws {
        try ensure(ContinuousClock.now < expires && active(), .expired)
        try ensure(lock.withLock { credential != nil }, .denied)
    }

    func close() {
        let token = lock.withLock {
            let old = credential
            credential = nil
            return old
        }
        guard let token else { return }
        // Local lock is immediate. Expiration on the server is also enforced
        // independently if the best-effort close never leaves the device.
        DispatchQueue.global(qos: .utility).async { [issuer, account] in
            _ = try? Self.send(.closeSession, body: Data("{}".utf8), issuer: issuer,
                               token: token, account: account, check: {})
        }
    }

    private struct Grant: Decodable { let owner, token: String }

    static func redeem(issuer: String, verifier: Data, active: @escaping @Sendable () -> Bool) throws -> AppleVaultChannel {
        try VaultBinding.validate(issuer: issuer)
        try ensure(verifier.count == 32)
        let proof = try JSONEncoder().encode(["verifier": verifier.wire])
        let result = try send(.redeem, body: proof, issuer: issuer, token: nil, account: nil) {
            try ensure(active(), .expired)
        }
        let grant = try JSONDecoder().decode(Grant.self, from: result)
        return try AppleVaultChannel(issuer: issuer, owner: grant.owner, token: grant.token, active: active)
    }

    func post(_ action: VaultEndpoint, body: Data) throws -> Data {
        try ensure(!Thread.isMainThread, .unavailable)
        try check()
        guard let token = lock.withLock({ credential }) else { throw VaultFailure.denied }
        return try Self.send(action, body: body, issuer: issuer, token: token, account: account, check: check)
    }

    private static func send(_ action: VaultEndpoint, body: Data, issuer: String, token: String?,
                             account: String?, check: () throws -> Void) throws -> Data {
        try ensure(!Thread.isMainThread, .unavailable)
        guard let url = URL(string: issuer + "/account/protected-vault/" + action.rawValue)
        else { throw VaultFailure.denied }
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        let reply = VaultReply(limit: action.maxReply)
        let session = URLSession(configuration: config, delegate: reply, delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData)
        request.httpMethod = "POST"
        request.httpBody = body
        request.allHTTPHeaderFields = [
            "Content-Type": "application/json", "Cache-Control": "no-store",
            "X-AuthNJS-Native": "account-manager", "X-AuthNJS-Request": "account-consent"
        ]
        if let token, let account {
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
            request.setValue(account, forHTTPHeaderField: "X-XID-Vault-Account")
        } else { try ensure(action == .redeem, .denied) }
        try check()
        session.dataTask(with: request).resume()
        return try reply.receive(action, check)
    }
}
