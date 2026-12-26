// SPDX-License-Identifier: AGPL-3.0-only
// Internal to the isolated manager. This target must never be embedded in the
// remotely loaded dashboard, a widget, or a third-party application.
import CryptoKit
import Foundation

enum VaultFailure: Error {
    case binding, expired, malformed, missing, changed, unavailable, duplicate, denied
}

func ensure(_ condition: Bool, _ failure: VaultFailure = .binding) throws {
    guard condition else { throw failure }
}

extension Data {
    var wire: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    init(wire value: String, count: Int? = nil, maxBytes: Int = 96 * 1024) throws {
        try ensure(!value.isEmpty && value.utf8.count <= (maxBytes * 4 + 2) / 3, .malformed)
        var base = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        base += String(repeating: "=", count: (4 - base.utf8.count % 4) % 4)
        guard let bytes = Data(base64Encoded: base), bytes.wire == value,
              count == nil || count == bytes.count else { throw VaultFailure.malformed }
        self = bytes
    }
}

func wireJSON(_ parts: [Any]) throws -> Data {
    try JSONSerialization.data(withJSONObject: parts, options: [.withoutEscapingSlashes])
}

func context(_ purpose: String, _ scope: [String]) throws -> Data {
    try wireJSON(["xcenter-protected-v1", purpose] + scope)
}

func digest(_ data: Data) -> String { Data(SHA256.hash(data: data)).wire }

func marker(_ text: String) -> Bool {
    (1...100).contains(text.utf8.count) && text.utf8.allSatisfy {
        (65...90).contains($0) || (97...122).contains($0) ||
        (48...57).contains($0) || $0 == 45 || $0 == 95
    }
}

func current(_ deadline: Int64) throws {
    let now = Int64(Date().timeIntervalSince1970 * 1000)
    try ensure(deadline > now && deadline <= now + 300_000, .expired)
}

struct VaultBinding {
    let issuer: String
    let account: String
    let vault: String
    let keyID: String
    var scope: [String] { [issuer, vault, "device-root"] }

    static func validate(issuer: String) throws {
        // Require an explicit, canonical HTTPS origin supplied by the trusted host.
        guard let origin = URLComponents(string: issuer), let host = origin.host,
              origin.scheme == "https", !host.isEmpty, host == host.lowercased(),
              host.utf8.allSatisfy({ (97...122).contains($0) || (48...57).contains($0) || $0 == 45 || $0 == 46 }),
              origin.port != 443, (1...65535).contains(origin.port ?? 443),
              "https://" + host + (origin.port.map { ":" + String($0) } ?? "") == issuer
        else { throw VaultFailure.binding }
    }

    init(issuer: String, account: String, vault: String) throws {
        try Self.validate(issuer: issuer)
        _ = try Data(wire: account, count: 32)
        _ = try Data(wire: vault, count: 32)
        self.issuer = issuer
        self.account = account
        self.vault = vault
        keyID = digest(try context("native custody", [issuer, account, vault]))
    }

    func collection(_ name: String) throws -> [String] {
        try ensure(marker(name) && name != "device-root")
        return [issuer, vault, name]
    }

    func object(_ namespace: String, _ id: String, _ revision: Int64) throws -> [String] {
        try ensure(marker(id) && (1...9_007_199_254_740_991).contains(revision))
        return try collection(namespace) + [id, String(revision)]
    }
}

struct VaultEnvelope: Codable, Equatable {
    let version: Int
    let iv, data: String

    init(sealing plaintext: Data, key: SymmetricKey, aad: Data) throws {
        let sealed = try AES.GCM.seal(plaintext, using: key, authenticating: aad)
        version = 1
        iv = Data(sealed.nonce).wire
        data = (sealed.ciphertext + sealed.tag).wire
    }

    func open(key: SymmetricKey, aad: Data, exactSize: Int? = nil) throws -> Data {
        try ensure(version == 1, .malformed)
        let bytes = try Data(wire: data, count: exactSize.map { $0 + 16 })
        try ensure(bytes.count >= 16, .malformed)
        let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: Data(wire: iv, count: 12)),
                                        ciphertext: bytes.dropLast(16), tag: bytes.suffix(16))
        return try AES.GCM.open(box, using: key, authenticating: aad)
    }
}

struct VaultRequest: Codable, Equatable {
    let id, target: String
    let scope: [String]
    let expires: Int64

    func fingerprint(approver: String) throws -> String {
        let bytes = try wireJSON(["xid-device-pairing-v1", id, scope, target, expires, approver])
        return comparisonGroups(bytes)
    }
}

func comparisonGroups(_ data: Data) -> String {
    SHA256.hash(data: data).prefix(16).enumerated().map {
        ($0.offset > 0 && $0.offset % 2 == 0 ? " " : "") + String(format: "%02x", $0.element)
    }.joined()
}

struct VaultPacket: Codable {
    let sender: String
    let envelope: VaultEnvelope
}

struct VaultGrant: Codable {
    let scope: [String]
    let requestId, target, mode: String
    let expiry: Int64
    let packet: VaultPacket

    func signedMessage() throws -> Data {
        try context("signed approval", scope + [requestId, target, mode, String(expiry), packet.sender,
                                                packet.envelope.iv, packet.envelope.data])
    }
}

struct DeviceApproval: Encodable {
    let device: String
    let approval: VaultGrant
    let signature: String
}

struct VaultWrite: Encodable {
    let namespace, id: String
    let revision: Int64
    let envelope: VaultEnvelope
    let device, signature: String
}

func transferKey(_ privateKey: P256.KeyAgreement.PrivateKey, peer: String, binding: [String]) throws -> SymmetricKey {
    let key = try P256.KeyAgreement.PublicKey(x963Representation: Data(wire: peer, count: 65))
    return try privateKey.sharedSecretFromKeyAgreement(with: key).hkdfDerivedSymmetricKey(
        using: SHA256.self, salt: Data(count: 32), sharedInfo: context("handoff key", binding), outputByteCount: 32)
}
