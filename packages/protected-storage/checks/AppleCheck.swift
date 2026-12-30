// SPDX-License-Identifier: AGPL-3.0-only
// Test-only adapter. No Keychain operations or real identities. A fixed
// conversation with the synthetic Node server, never a runtime command API.
import CryptoKit
import Foundation

private struct FixtureSigner: DeviceSigner {
    private let signing: P256.Signing.PrivateKey
    init() { signing = P256.Signing.PrivateKey() }
    init(reference: Data) throws { signing = try P256.Signing.PrivateKey(rawRepresentation: reference) }
    var reference: Data { signing.rawRepresentation }
    var publicPoint: String { signing.publicKey.x963Representation.wire }
    func signature(_ message: Data) throws -> String {
        try signing.signature(for: message).rawRepresentation.wire
    }
}

private final class FixtureStore: DeviceCustody {
    #if targetEnvironment(simulator) && XID_CHECK_APPLE_SIGNER
    typealias Signer = AppleSigner
    #else
    typealias Signer = FixtureSigner
    #endif
    var rows: [String: Data] = [:]
    var preventReopen = false
    func add(_ id: String, data: Data) throws {
        if rows[id] != nil { throw VaultFailure.duplicate }
        rows[id] = data
    }
    func load(_ id: String) throws -> Data {
        guard !preventReopen, let item = rows[id] else { throw VaultFailure.missing }
        return item
    }
    var floors: [String: Data] = [:]
    var unavailable = false
    func revision(_ id: String, index: String, check: VaultRevision) throws {
        try ensure(!unavailable && rows[id] != nil)
        if let result = try check.transition(from: floors[index]) { floors[index] = result }
    }
    func forget(_ id: String) { rows[id] = nil; floors.removeAll() }
}

private func next() throws -> String {
    guard let value = readLine(), !value.isEmpty else { throw VaultFailure.malformed }
    return value
}
private func send(_ values: String...) {
    FileHandle.standardOutput.write(Data((values.joined(separator: "\n") + "\n").utf8))
}
private func deadline() throws -> Int64 {
    guard let time = try Int64(next()) else { throw VaultFailure.malformed }
    return time
}
private func rejects<T>(_ fn: () throws -> T) {
    do { _ = try fn(); fatalError("unexpected success") } catch { }
}
private func envelope() throws -> VaultEnvelope {
    try JSONDecoder().decode(VaultEnvelope.self, from: JSONSerialization.data(withJSONObject: ["version": 1, "iv": next(), "data": next()] as [String: Any]))
}

@main
struct PairingCheck {
    private static func checkSetup() throws {
        let issuer = try next(), owner = try next()
        let store = FixtureStore()
        let enrollment = VaultEnrollment(store: store) { $0.account == owner && $0.issuer == issuer }
        rejects { try enrollment.prepare(issuer: issuer, account: owner) { _ in Data(count: 32).wire } }
        try ensure(store.rows.isEmpty)
        let locked = FixtureStore()
        locked.preventReopen = true
        rejects { try VaultEnrollment(store: locked) { _ in true }.prepare(issuer: issuer, account: owner) { $0 } }
        try ensure(locked.rows.count == 1)
        let request = try enrollment.prepare(issuer: issuer, account: owner) { code in
            send(code)
            return code
        }
        let info = request.info
        rejects { try request.confirm(info, devices: []) }
        try request.confirm(info, devices: [request.device])
        send(info.id, request.device, info.recovery.iv, info.recovery.data,
             info.authority.signer, info.authority.wrapped.iv, info.authority.wrapped.data)
        try ensure(try next() == "registered")
        let binding = try VaultBinding(issuer: issuer, account: owner, vault: info.id)
        let manager = VaultManager(binding: binding, signer: request.device, custody: store) { _, _ in true }
        let result = try manager.write(namespace: "private", id: "sample", revision: 1, plaintext: Data("initial".utf8))
        send(result.envelope.iv, result.envelope.data, result.signature)
    }

    private static func checkRestore() throws {
        let binding = try VaultBinding(issuer: next(), account: next(), vault: next())
        let code = try next()
        let info = try VaultRecoveryInfo(id: binding.vault, recovery: envelope(),
                                         authority: .init(signer: next(), wrapped: envelope()))
        let store = FixtureStore()
        var signedIn = true
        let enrollment = VaultEnrollment(store: store) { _ in signedIn }
        var active: [String] = []
        func restore(_ code: String, _ confirmed: Bool, resume: Bool = false) throws -> String {
            try enrollment.recover(binding: binding, info: info, code: code, resume: resume, confirmReplacement: { confirmed },
                                    activeDevices: { active }, challenge: { id, signer in
                guard !resume && confirmed else { fatalError("unexpected challenge") }
                send(signer)
                return try VaultRecoveryChallenge(id: id, device: signer, nonce: next(), expires: deadline())
            }, replace: { result in
                try ensure(!store.rows.isEmpty)
                send(result.signature, result.proof)
                try ensure(try next() == "registered")
                active = [result.device]
            })
        }
        rejects { try restore(Data(count: 32).wire, true) }
        rejects { try restore(code, false) }
        rejects { try restore(code, true, resume: true) }
        signedIn = false
        rejects { try restore(code, true) }
        signedIn = true
        try ensure(store.rows.isEmpty)
        let signer = try restore(code, true)
        try ensure(try restore(code, true, resume: true) == signer)
        rejects { try restore(Data(count: 32).wire, true, resume: true) }
        active.append(info.authority.signer)
        rejects { try restore(code, true, resume: true) }
        let manager = VaultManager(binding: binding, signer: signer, custody: store) { _, _ in true }
        let data = try manager.read(namespace: "private", id: "sample", revision: 1, envelope: envelope())
        send(digest(data))
    }

    private final class Pipe: VaultChannel {
        let label, issuer, account: String
        var live = true
        init(_ tag: String, _ origin: String, _ owner: String) {
            label = tag
            issuer = origin
            account = owner
        }
        func close() { live = false }
        func check() throws { try ensure(live, .expired) }
        func post(_ action: VaultEndpoint, body: Data) throws -> Data {
            send(label, action.rawValue, body.wire)
            let reply = try next()
            if reply == "lost" { throw VaultFailure.unavailable }
            if reply == "pending" { throw VaultFailure.missing }
            return try Data(wire: reply, maxBytes: action.maxReply)
        }
    }

    private static func checkHost() throws {
        let issuer = try next(), account = try next()
        func host(_ id: String) -> VaultHost<FixtureStore> {
            VaultHost(remote: Pipe(id, issuer, account), store: FixtureStore())
        }
        let first = host("a"), phone = host("b"), last = host("c")
        try ensure(try first.open().access == .start)
        _ = try first.begin()
        first.cancel()
        rejects { try first.finish(code: "discarded") }
        let code = try first.begin()
        rejects { try first.finish(code: "mistyped") }
        // The server accepted setup, but this device lost its final reply.
        rejects { try first.finish(code: code) }
        let a = try first.open()
        try ensure(a.username == "demo" && a.access == .trusted && a.devices.count == 1)
        let source = Data(repeating: 93, count: VaultDocument.block + 4)
        var offset = 0
        let item = try first.saveDocument(name: "synthetic-file.bin", size: source.count, text: false) { count in
            let stop = min(offset + count, source.count)
            defer { offset = stop }
            return source.subdata(in: offset..<stop)
        }
        let pin = a.devices[0].code
        try ensure(try phone.open().access == .connect)
        rejects { try phone.connect(code: "another device") }
        let comparison = try phone.connect(code: pin)
        rejects { try phone.accept(confirmed: false) }
        rejects { try phone.accept(confirmed: true) }
        let firstReview = try first.open().requests[0]
        try ensure(firstReview.comparison == comparison.comparison)
        rejects { try first.decide(firstReview, approve: true, finalGroup: "z") }
        _ = try first.decide(firstReview, approve: true, finalGroup: String(comparison.comparison.suffix(4)))
        let b = try phone.accept(confirmed: true)
        try ensure(b.me != a.me && b.access == .trusted && b.devices.count == 2)
        let page = try phone.documents()
        try ensure(page.items == [item] && !page.more)
        var copy = Data()
        try phone.readDocument(item) { copy.append($0) }
        try ensure(copy == source)
        rejects { try phone.accept(confirmed: true) }
        try ensure(try last.open().access == .connect)
        let sender = b.devices.first { $0.signer == b.me }!
        _ = try last.connect(code: sender.code)
        let rejection = try phone.open().requests[0]
        try ensure(try phone.decide(rejection, approve: false, finalGroup: "").requests.isEmpty)
        rejects { try last.accept(confirmed: true) }
        last.cancel()
        let request = try last.connect(code: sender.code)
        let fresh = try phone.open().requests[0]
        _ = try phone.decide(fresh, approve: true, finalGroup: String(request.comparison.suffix(4)))
        let c = try last.accept(confirmed: true)
        try ensure(c.devices.count == 3)
        rejects { try last.remove(target: c.me!) }
        let reduced = try phone.remove(target: c.me!)
        try ensure(reduced.devices.count == 2)
        try ensure(try last.open().access == .replaceLocal)
        rejects { try last.recover(code: code, confirmed: false) }
        rejects { try last.recover(code: "wrong", confirmed: true) }
        rejects { try last.recover(code: code, confirmed: true) }
        let recovered = try last.open()
        try ensure(recovered.access == .trusted && recovered.devices.count == 1)
        try ensure(try last.documents().items == [item])
        try last.removeDocument(item)
        try ensure(try last.documents().items.isEmpty)
        rejects { try first.documents() }
        try ensure(try first.open().access == .replaceLocal)
        try ensure(try phone.open().access == .replaceLocal)
        first.lock()
        phone.lock()
        last.lock()
        rejects { try last.open() }
        send("locked")
    }

    static func main() throws {
        let operation = try next()
        if operation == "host" { return try checkHost() }
        if operation == "setup" { return try checkSetup() }
        if operation == "recover" { return try checkRestore() }
        try ensure(operation == "pair")
        let binding = try VaultBinding(issuer: next(), account: next(), vault: next())
        let approver = try next()
        rejects { try VaultBinding(issuer: binding.issuer + "/extra", account: binding.account, vault: binding.vault) }
        rejects { try binding.collection("device-root") }
        let store = FixtureStore()
        let pairing = try VaultPairing(binding: binding, pinnedSigner: approver, custody: store)
        let signer = pairing.signer
        send(pairing.target, signer)
        let request = try VaultRequest(id: next(), target: pairing.target, scope: binding.scope + [signer],
                                       expires: deadline())
        let expired = VaultRequest(id: request.id, target: request.target, scope: request.scope, expires: 1)
        rejects { try pairing.prepare(expired) }
        let fingerprint = try pairing.prepare(request)
        rejects { try pairing.prepare(request) }
        rejects { try pairing.claim(confirmedFingerprint: "wrong") }
        let proof = try pairing.claim(confirmedFingerprint: fingerprint)
        rejects { try pairing.claim(confirmedFingerprint: fingerprint) }
        send(fingerprint, proof)
        let packet = try VaultPacket(sender: next(), envelope: envelope())
        let signature = try next()
        let grant = VaultGrant(scope: request.scope, requestId: request.id, target: request.target,
                               mode: "device", expiry: request.expires, packet: packet)
        let scenario = try next()
        if scenario != "ok" {
            rejects { try pairing.receive(grant, device: approver, signature: signature) { scenario != "logout" } }
            try ensure(store.rows.isEmpty)
            send("rejected")
            return
        }
        try pairing.receive(grant, device: approver, signature: signature) { true }
        rejects { try pairing.receive(grant, device: approver, signature: signature) { true } }
        rejects { try store.add(binding.keyID, data: Data()) }
        send("reopened")
        let incoming = try envelope()
        let reopened = FixtureStore()
        reopened.rows = store.rows
        let manager = VaultManager(binding: binding, signer: signer, custody: reopened, stillTrusted: { _, _ in true })
        let denied = VaultManager(binding: binding, signer: approver, custody: reopened, stillTrusted: { _, _ in true })
        rejects { try denied.read(namespace: "private", id: "sample", revision: 1, envelope: incoming) }
        let changed = try VaultBinding(issuer: binding.issuer, account: Data(repeating: 3, count: 32).wire,
                                       vault: binding.vault)
        let other = VaultManager(binding: changed, signer: signer, custody: reopened, stillTrusted: { _, _ in true })
        rejects { try other.read(namespace: "private", id: "sample", revision: 1, envelope: incoming) }
        var trustChecks = 0
        let late = VaultManager(binding: binding, signer: signer, custody: reopened) { _, _ in
            trustChecks += 1
            return trustChecks < 3
        }
        rejects { try late.read(namespace: "private", id: "sample", revision: 1, envelope: incoming) }
        rejects { try manager.read(namespace: "private", id: "other", revision: 1, envelope: incoming) }
        rejects { try manager.read(namespace: "private", id: "sample", revision: 2, envelope: incoming) }
        try manager.missing(namespace: "private", id: "sample")
        rejects { try manager.write(namespace: "private", id: "sample", revision: 2, plaintext: Data()) }
        reopened.unavailable = true
        rejects { try manager.read(namespace: "private", id: "sample", revision: 1, envelope: incoming) }
        reopened.unavailable = false
        rejects { try manager.write(namespace: "private", id: "sample", revision: 2, plaintext: Data(count: 96 * 1024)) }
        let bytes = try manager.read(namespace: "private", id: "sample", revision: 1, envelope: incoming)
        rejects { try manager.missing(namespace: "private", id: "sample") }
        rejects { try manager.write(namespace: "private", id: "sample", revision: 1, plaintext: bytes) }
        let alternate = try manager.write(namespace: "private", id: "sample", revision: 2, plaintext: bytes)
        let update = try manager.write(namespace: "private", id: "sample", revision: 2, plaintext: bytes + Data([42]))
        send(digest(bytes), update.envelope.iv, update.envelope.data, update.signature)
        let committed = try envelope()
        try ensure(try manager.read(namespace: "private", id: "sample", revision: 2, envelope: committed) == bytes + Data([42]))
        let restored = FixtureStore()
        restored.rows = reopened.rows
        restored.floors = reopened.floors
        let again = VaultManager(binding: binding, signer: signer, custody: restored, stillTrusted: { _, _ in true })
        try ensure(try again.read(namespace: "private", id: "sample", revision: 2, envelope: committed) == bytes + Data([42]))
        rejects { try again.read(namespace: "private", id: "sample", revision: 1, envelope: incoming) }
        rejects { try again.read(namespace: "private", id: "sample", revision: 2, envelope: alternate.envelope) }
        rejects { try again.missing(namespace: "private", id: "sample") }
        try again.missing(namespace: "private", id: "another")
        try again.missing(namespace: "second", id: "sample")
        restored.floors[restored.floors.keys.first!] = Data([0])
        rejects { try again.read(namespace: "private", id: "sample", revision: 2, envelope: committed) }
        let web = try VaultRequest(id: next(), target: next(), scope: binding.collection("private"), expires: deadline())
        let comparison = try next()
        func review(_ request: VaultRequest, _ mode: String) throws -> VaultReview {
            try VaultReview(binding: binding, signer: signer, request: request, mode: mode)
        }
        let browserReview = try review(web, "web")
        rejects { try review(web, "device") }
        rejects { try review(VaultRequest(id: web.id, target: web.target, scope: binding.scope, expires: web.expires), "web") }
        rejects { try manager.approve(browserReview, compared: "wrong") { browserReview } }
        let signed = try manager.approve(browserReview, compared: comparison) { browserReview }
        let wrapped = signed.approval.packet
        send(wrapped.sender, wrapped.envelope.iv, wrapped.envelope.data, signed.signature)
        let refused = try review(VaultRequest(id: next(), target: next(), scope: binding.collection("private"),
                                               expires: deadline()), "web")
        rejects { try manager.decline(refused) { browserReview } }
        send(try manager.decline(refused) { refused }.signature)

        let requestID = try next(), recipient = try next(), expiry = try deadline(), writer = try next()
        let transferCode = try next()
        func writerRequest(_ key: String, expires: Int64 = expiry) -> VaultRequest {
            VaultRequest(id: requestID, target: recipient, scope: binding.scope + [key], expires: expires)
        }
        rejects { try review(writerRequest(signer), "device") }
        rejects { try review(writerRequest(recipient), "device") }
        rejects { try review(writerRequest(writer, expires: 1), "device") }
        rejects { try review(writerRequest(writer), "web") }
        let enroll = try review(writerRequest(writer), "device")
        rejects { try manager.approve(enroll, compared: comparison) { enroll } }
        rejects { try manager.approve(enroll, compared: transferCode) { browserReview } }
        let inactive = VaultManager(binding: binding, signer: signer, custody: reopened, stillTrusted: { _, _ in false })
        rejects { try inactive.approve(enroll, compared: transferCode) { enroll } }
        let result = try manager.approve(enroll, compared: transferCode) { enroll }
        let transfer = result.approval.packet
        send(transfer.sender, transfer.envelope.iv, transfer.envelope.data, result.signature)
        let challenge = try VaultRevokeChallenge(scope: [binding.issuer, binding.vault], target: writer, nonce: next(), expires: deadline())
        rejects { try manager.revoke(challenge, confirmedTarget: signer) }
        rejects { try inactive.revoke(challenge, confirmedTarget: writer) }
        send(try manager.revoke(challenge, confirmedTarget: writer).signature)
        reopened.forget(binding.keyID)
        rejects { try manager.write(namespace: "private", id: "sample", revision: 3, plaintext: bytes) }
        send("forgotten")
    }
}
