// SPDX-License-Identifier: AGPL-3.0-only
import CryptoKit
import Foundation

// The trusted host supplies a current, independently verified device binding,
// explicit approval and serialized network I/O. Custody enforces revision floors.
// No method returns a private key, the vault root or a collection key.
struct VaultManager<Store: DeviceCustody> {
    let binding: VaultBinding
    let signer: String
    let custody: Store
    let stillTrusted: (VaultBinding, String) throws -> Bool

    private func operate<T>(_ scope: [String], _ perform: (SymmetricKey, Store.Signer) throws -> T) throws -> T {
        try ensure(try stillTrusted(binding, signer), .denied)
        var data = try custody.load(binding.keyID)
        defer { data.resetBytes(in: 0..<data.count) }
        let stored = try PropertyListDecoder().decode(LocalVaultRecord.self, from: data)
        try ensure(stored.binding == binding.keyID && stored.root.count == 32, .changed)
        let device = try Store.Signer(reference: stored.reference)
        try ensure(device.publicPoint == signer, .changed)
        let key = HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: stored.root),
                                         salt: Data(count: 32), info: try context("collection key", scope),
                                         outputByteCount: 32)
        try ensure(try stillTrusted(binding, signer), .denied)
        let result = try perform(key, device)
        try ensure(try stillTrusted(binding, signer), .denied)
        return result
    }

    private func check(_ key: SymmetricKey, _ namespace: String, _ id: String, _ change: VaultRevision) throws {
        let index = try VaultRevision.index(key, [binding.keyID, signer, namespace, id])
        try ensure(try stillTrusted(binding, signer), .denied)
        try custody.revision(binding.keyID, index: index, check: change)
    }

    func missing(namespace: String, id: String) throws {
        _ = try binding.object(namespace, id, 1)
        try operate(binding.collection(namespace)) { key, _ in
            try check(key, namespace, id, .absent)
        }
    }

    func read(namespace: String, id: String, revision: Int64, envelope: VaultEnvelope) throws -> Data {
        let scope = try binding.object(namespace, id, revision)
        return try operate(binding.collection(namespace)) { key, _ in
            var plaintext = try envelope.open(key: key, aad: context("object", scope))
            do {
                try check(key, namespace, id, .observed(revision, envelope))
                return plaintext
            } catch {
                plaintext.resetBytes(in: 0..<plaintext.count)
                throw error
            }
        }
    }

    func write(namespace: String, id: String, revision: Int64, plaintext: Data) throws -> VaultWrite {
        try ensure(plaintext.count <= 96 * 1024 - 16, .malformed)
        let scope = try binding.object(namespace, id, revision)
        return try operate(binding.collection(namespace)) { key, device in
            try check(key, namespace, id, .preparing(revision))
            let envelope = try VaultEnvelope(sealing: plaintext, key: key, aad: context("object", scope))
            let message = try context("object write", scope + [envelope.iv, envelope.data])
            return try VaultWrite(namespace: namespace, id: id, revision: revision,
                                  envelope: envelope, device: signer, signature: device.signature(message))
        }
    }

    // The host shows the exact collection and expiry in trusted UI. Only that
    // collection is wrapped for the selected ephemeral browser key.
    func approveBrowser(_ request: VaultRequest, namespace: String,
                        confirm: (VaultRequest) throws -> Bool) throws -> DeviceApproval {
        let scope = try binding.collection(namespace)
        try ensure(request.scope == scope)
        try current(request.expires)
        _ = try Data(wire: request.id, count: 32)
        _ = try P256.KeyAgreement.PublicKey(x963Representation: Data(wire: request.target, count: 65))
        try ensure(try confirm(request), .denied)
        let result = try operate(scope) { key, device in
            try current(request.expires)
            let sender = P256.KeyAgreement.PrivateKey()
            let point = sender.publicKey.x963Representation.wire
            let channel = scope + [request.id, point, request.target]
            let transport = try transferKey(sender, peer: request.target, binding: channel)
            let wrapped = try key.withUnsafeBytes { bytes in
                var copy = Data(bytes)
                defer { copy.resetBytes(in: 0..<copy.count) }
                return try VaultEnvelope(sealing: copy, key: transport, aad: context("handoff", channel))
            }
            let grant = VaultGrant(scope: scope, requestId: request.id, target: request.target, mode: "web",
                                   expiry: request.expires, packet: VaultPacket(sender: point, envelope: wrapped))
            return try DeviceApproval(device: signer, approval: grant,
                                      signature: device.signature(grant.signedMessage()))
        }
        try current(request.expires)
        return result
    }
}
