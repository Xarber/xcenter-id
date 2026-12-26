// SPDX-License-Identifier: AGPL-3.0-only
import CryptoKit
import Foundation

// A single request lives only in the trusted manager. The caller pins the
// existing device before asking the service for a pairing, compares the
// fingerprint on both screens and uses the receive-only claim first.
final class VaultPairing<Store: DeviceCustody> {
    private let binding: VaultBinding
    private let approver: P256.Signing.PublicKey
    private let store: Store
    private var signing: Store.Signer?
    private var recipient: P256.KeyAgreement.PrivateKey?
    private var pending: VaultRequest?
    private var confirmed = false
    let signer: String
    let target: String

    init(binding: VaultBinding, pinnedSigner: String, custody: Store) throws {
        self.binding = binding
        approver = try P256.Signing.PublicKey(x963Representation: Data(wire: pinnedSigner, count: 65))
        store = custody
        let device = try Store.Signer()
        let receiving = P256.KeyAgreement.PrivateKey()
        signing = device
        signer = device.publicPoint
        recipient = receiving
        target = receiving.publicKey.x963Representation.wire
        try ensure(signer != pinnedSigner)
    }

    func close() {
        recipient = nil
        signing = nil
        pending = nil
        confirmed = false
    }

    func prepare(_ request: VaultRequest) throws -> String {
        try ensure(recipient != nil && pending == nil && request.target == target)
        try ensure(request.scope == binding.scope + [signer])
        _ = try Data(wire: request.id, count: 32)
        try current(request.expires)
        pending = request
        return try request.fingerprint(approver: approver.x963Representation.wire)
    }

    func claim(confirmedFingerprint: String) throws -> String {
        guard let request = pending, let signing else { throw VaultFailure.missing }
        try ensure(!confirmed && confirmedFingerprint == (try request.fingerprint(approver: approver.x963Representation.wire)), .denied)
        try current(request.expires)
        let proof = try signing.signature(context("claim device", request.scope + [request.id, target]))
        confirmed = true
        return proof
    }

    // Consume a signed response exactly once. The service must not activate
    // this signer before the new device can reopen the protected record.
    func receive(_ grant: VaultGrant, device: String, signature: String,
                 stillSignedIn: () throws -> Bool) throws {
        guard let request = pending, let recipient, let signing, confirmed else { throw VaultFailure.missing }
        defer { close() }
        try ensure(try stillSignedIn(), .denied)
        try current(request.expires)
        try ensure(grant.mode == "device" && device == approver.x963Representation.wire &&
                   grant.scope == request.scope && grant.requestId == request.id &&
                   grant.expiry == request.expires && grant.target == target)
        let packet = grant.packet
        try ensure(packet.envelope.data.utf8.count == 64 && packet.envelope.iv.utf8.count == 16 &&
                   packet.sender.utf8.count == 87, .malformed)
        let proof = try P256.Signing.ECDSASignature(rawRepresentation: Data(wire: signature, count: 64))
        try ensure(try approver.isValidSignature(proof, for: grant.signedMessage()), .denied)
        let scope = grant.scope + [grant.requestId, packet.sender, target]
        let key = try transferKey(recipient, peer: packet.sender, binding: scope)
        var vaultKey = try packet.envelope.open(key: key, aad: context("handoff", scope), exactSize: 32)
        defer { vaultKey.resetBytes(in: 0..<vaultKey.count) }
        try ensure(try stillSignedIn(), .denied)
        try current(request.expires)
        try LocalVaultRecord.enroll(root: vaultKey, signing: signing, binding: binding, store: store, nonce: request.id)
        try ensure(try stillSignedIn(), .denied)
        try current(request.expires)
    }
}

struct LocalVaultRecord: Codable {
    let binding: String
    let root, reference: Data

    // Initial setup, recovery and pairing all require the same durable proof.
    // The local key must reopen before the service authorizes this writer.
    static func enroll<Store: DeviceCustody>(root: Data, signing: Store.Signer, binding: VaultBinding,
                                              store: Store, nonce: String) throws {
        try ensure(root.count == 32)
        let stored = LocalVaultRecord(binding: binding.keyID, root: root, reference: signing.reference)
        let encoder = PropertyListEncoder()
        encoder.outputFormat = .binary
        var data = try encoder.encode(stored)
        defer { data.resetBytes(in: 0..<data.count) }
        try store.add(binding.keyID, data: data)
        let reopened = try reopen(root: root, binding: binding, store: store, nonce: nonce)
        try ensure(reopened.publicPoint == signing.publicPoint, .changed)
    }

    static func reopen<Store: DeviceCustody>(root: Data, binding: VaultBinding, store: Store,
                                             nonce: String) throws -> Store.Signer {
        var opened = try store.load(binding.keyID)
        defer { opened.resetBytes(in: 0..<opened.count) }
        let restored = try PropertyListDecoder().decode(Self.self, from: opened)
        try ensure(restored.binding == binding.keyID && root.count == 32 && restored.root == root, .changed)
        let reopened = try Store.Signer(reference: restored.reference)
        let challenge = try context("local confirmation", [binding.keyID, nonce])
        let test = try P256.Signing.ECDSASignature(rawRepresentation: Data(wire: reopened.signature(challenge), count: 64))
        let publicKey = try P256.Signing.PublicKey(x963Representation: Data(wire: reopened.publicPoint, count: 65))
        try ensure(publicKey.isValidSignature(test, for: challenge), .changed)
        return reopened
    }
}
