// SPDX-License-Identifier: AGPL-3.0-only
// Only the separately trusted native manager can construct a channel. Keep
// its credential out of URLs, general web sessions, logs, and view models.
import Foundation

enum VaultEndpoint: String {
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
        try ensure(body.count <= 8192, .malformed)
        let data = try post(action, body: body)
        try check()
        try ensure(!data.isEmpty && data.count <= 32768, .malformed)
        return try JSONDecoder().decode(U.self, from: data)
    }
}

// One request per delegate. All mutations are on the session's serial
// delegate queue. The worker takes the reply only after completion.
private final class VaultReply: NSObject, URLSessionDataDelegate, @unchecked Sendable {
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
            && response.mimeType == "application/json" && response.expectedContentLength <= 32768
        completionHandler(accepted ? .allow : .cancel)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard accepted && bytes.count + data.count <= 32768 else {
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

    func check() throws {
        try ensure(ContinuousClock.now < expires && active(), .expired)
        try ensure(lock.withLock { credential != nil }, .denied)
    }

    func close() { lock.withLock { credential = nil } }

    func post(_ action: VaultEndpoint, body: Data) throws -> Data {
        try ensure(!Thread.isMainThread, .unavailable)
        try check()
        guard let token = lock.withLock({ credential }),
              let url = URL(string: issuer + "/account/protected-vault/" + action.rawValue)
        else { throw VaultFailure.denied }
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        let reply = VaultReply()
        let session = URLSession(configuration: config, delegate: reply, delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData)
        request.httpMethod = "POST"
        request.httpBody = body
        request.allHTTPHeaderFields = [
            "Content-Type": "application/json", "Authorization": "Bearer " + token,
            "X-AuthNJS-Native": "account-manager", "X-AuthNJS-Request": "account-consent",
            "X-XID-Vault-Account": account
        ]
        try check()
        session.dataTask(with: request).resume()
        return try reply.receive(action, check)
    }
}
