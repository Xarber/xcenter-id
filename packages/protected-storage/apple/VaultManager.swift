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

    private func withDevice<T>(_ perform: (SymmetricKey, Store.Signer) throws -> T) throws -> T {
        try ensure(try stillTrusted(binding, signer), .denied)
        var data = try custody.load(binding.keyID)
        defer { data.resetBytes(in: 0..<data.count) }
        let stored = try PropertyListDecoder().decode(LocalVaultRecord.self, from: data)
        try ensure(stored.binding == binding.keyID && stored.root.count == 32, .changed)
        let device = try Store.Signer(reference: stored.reference)
        try ensure(device.publicPoint == signer, .changed)
        try ensure(try stillTrusted(binding, signer), .denied)
        let result = try perform(SymmetricKey(data: stored.root), device)
        try ensure(try stillTrusted(binding, signer), .denied)
        return result
    }

    private func collectionKey(_ root: SymmetricKey, _ scope: [String]) throws -> SymmetricKey {
        try ensure(scope.count == 3)
        try ensure(try scope == binding.collection(scope[2]))
        return HKDF<SHA256>.deriveKey(inputKeyMaterial: root, salt: Data(count: 32),
                                     info: try context("collection key", scope), outputByteCount: 32)
    }

    private func operate<T>(_ scope: [String], _ perform: (SymmetricKey, Store.Signer) throws -> T) throws -> T {
        try withDevice { root, device in try perform(collectionKey(root, scope), device) }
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

    private func validate(_ review: VaultReview) throws {
        let fresh = try VaultReview(binding: binding, signer: signer, request: review.request, mode: review.mode)
        try ensure(fresh == review, .changed)
        try ensure(try stillTrusted(binding, signer), .denied)
    }

    // The comparison is typed locally, after comparing both displays. The
    // request must still be identical on a fresh fetch at decision time.
    func approve(_ review: VaultReview, compared: String,
                 pending: () throws -> VaultReview) throws -> DeviceApproval {
        try validate(review)
        try ensure(compared == review.comparison, .denied)
        let request = review.request
        let result = try withDevice { root, device in
            try ensure(try review == pending(), .changed)
            try current(request.expires)
            let key: SymmetricKey
            switch review.purpose {
            case .temporaryRead: key = try collectionKey(root, request.scope)
            case .enroll: key = root
            }
            let sender = P256.KeyAgreement.PrivateKey()
            let point = sender.publicKey.x963Representation.wire
            let channel = request.scope + [request.id, point, request.target]
            let transport = try transferKey(sender, peer: request.target, binding: channel)
            let wrapped = try key.withUnsafeBytes { bytes in
                var copy = Data(bytes)
                defer { copy.resetBytes(in: 0..<copy.count) }
                return try VaultEnvelope(sealing: copy, key: transport, aad: context("handoff", channel))
            }
            let grant = VaultGrant(scope: request.scope, requestId: request.id, target: request.target, mode: review.mode,
                                   expiry: request.expires, packet: VaultPacket(sender: point, envelope: wrapped))
            return try DeviceApproval(device: signer, approval: grant,
                                      signature: device.signature(grant.signedMessage()))
        }
        try current(request.expires)
        return result
    }

    func decline(_ review: VaultReview, pending: () throws -> VaultReview) throws -> VaultRefusal {
        try validate(review)
        let request = review.request
        let result = try withDevice { _, device in
            try ensure(try review == pending(), .changed)
            try current(request.expires)
            let fields = request.scope + [request.id, request.target, String(request.expires)]
            return try VaultRefusal(device: signer, id: request.id,
                                     signature: device.signature(context("decline request", fields)))
        }
        try current(request.expires)
        return result
    }

    func revoke(_ challenge: VaultRevokeChallenge, confirmedTarget: String) throws -> VaultRemoval {
        try ensure(challenge.scope == [binding.issuer, binding.vault] &&
                   challenge.target == confirmedTarget && confirmedTarget != signer, .changed)
        try current(challenge.expires)
        _ = try Data(wire: challenge.nonce, count: 32)
        _ = try P256.Signing.PublicKey(x963Representation: Data(wire: confirmedTarget, count: 65))
        let result = try withDevice { _, device in
            try current(challenge.expires)
            let fields = challenge.scope + [challenge.nonce, confirmedTarget, String(challenge.expires)]
            return try VaultRemoval(device: signer, nonce: challenge.nonce,
                                     signature: device.signature(context("revoke device", fields)))
        }
        try current(challenge.expires)
        return result
    }
}
