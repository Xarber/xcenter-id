// SPDX-License-Identifier: AGPL-3.0-only
// This code runs only in the independently distributed trusted host. All
// operations run serially and require a foreground, owner-bound session.
import CryptoKit
import Foundation

struct VaultRecoveryInfo: Codable, Equatable {
    struct Authority: Codable, Equatable {
        let signer: String
        let wrapped: VaultEnvelope
    }

    let id: String
    let recovery: VaultEnvelope
    let authority: Authority
}

struct VaultRegistration: Encodable {
    let id, device: String
    let recovery: VaultEnvelope
    let authority: VaultRecoveryInfo.Authority
    var info: VaultRecoveryInfo { VaultRecoveryInfo(id: id, recovery: recovery, authority: authority) }

    // Reconcile an ambiguous reply against a fresh authenticated status.
    func confirm(_ remote: VaultRecoveryInfo, devices: [String]) throws {
        try ensure(remote == info && devices == [device], .changed)
    }
}

struct VaultRecoveryChallenge: Decodable {
    let id, device, nonce: String
    let expires: Int64
}

struct VaultRecoveryProof: Encodable {
    let id, device, nonce, signature, proof: String
}

struct VaultEnrollment<Store: DeviceCustody> {
    let store: Store
    let currentSession: (VaultBinding) throws -> Bool

    private func check(_ binding: VaultBinding) throws {
        try ensure(try currentSession(binding), .denied)
    }

    private func open(_ info: VaultRecoveryInfo, binding: VaultBinding, code: String) throws
        -> (Data, P256.Signing.PrivateKey) {
        try ensure(info.id == binding.vault && code.utf8.count <= 128 && info.authority.wrapped.data.utf8.count <= 683)
        var secret = try Data(wire: code.trimmingCharacters(in: .whitespacesAndNewlines), count: 32)
        defer { secret.resetBytes(in: 0..<secret.count) }
        let key = SymmetricKey(data: secret)
        let signer = info.authority.signer
        _ = try P256.Signing.PublicKey(x963Representation: Data(wire: signer, count: 65))
        var bytes = try info.authority.wrapped.open(key: key, aad: context("recovery signer", binding.scope + [signer]))
        defer { bytes.resetBytes(in: 0..<bytes.count) }
        let authority = try P256.Signing.PrivateKey(derRepresentation: bytes)
        try ensure(authority.publicKey.x963Representation.wire == signer, .changed)
        let root = try info.recovery.open(key: key, aad: context("recovery", binding.scope), exactSize: 32)
        return (root, authority)
    }

    struct Setup {
        fileprivate let binding: VaultBinding
        fileprivate let info: VaultRecoveryInfo
        fileprivate let rootDigest: String
    }

    // Between screens retain only the wrapped envelopes and a local verifier.
    // The recovery key is shown once, never serialized into the setup state.
    func begin(issuer: String, account: String) throws -> (Setup, String) {
        let vault = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0).wire }
        let binding = try VaultBinding(issuer: issuer, account: account, vault: vault)
        try check(binding)
        var root = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
        defer { root.resetBytes(in: 0..<root.count) }
        let key = SymmetricKey(size: .bits256)
        let recovery = try VaultEnvelope(sealing: root, key: key, aad: context("recovery", binding.scope))
        let authority = P256.Signing.PrivateKey()
        let signer = authority.publicKey.x963Representation.wire
        var encoded = authority.derRepresentation
        defer { encoded.resetBytes(in: 0..<encoded.count) }
        let wrapped = try VaultEnvelope(sealing: encoded, key: key,
                                        aad: context("recovery signer", binding.scope + [signer]))
        let info = VaultRecoveryInfo(id: vault, recovery: recovery, authority: .init(signer: signer, wrapped: wrapped))
        try check(binding)
        return (Setup(binding: binding, info: info, rootDigest: digest(root)), key.withUnsafeBytes { Data($0).wire })
    }

    func finish(_ setup: Setup, entered: String) throws -> VaultRegistration {
        let binding = setup.binding, info = setup.info
        try check(binding)
        var (restored, _) = try open(info, binding: binding, code: entered)
        defer { restored.resetBytes(in: 0..<restored.count) }
        try ensure(digest(restored) == setup.rootDigest, .changed)
        let device = try Store.Signer()
        try ensure(device.publicPoint != info.authority.signer)
        try check(binding)
        try LocalVaultRecord.enroll(root: restored, signing: device, binding: binding, store: store, nonce: info.id)
        try check(binding)
        return VaultRegistration(id: info.id, device: device.publicPoint, recovery: info.recovery, authority: info.authority)
    }

    func prepare(issuer: String, account: String, confirm: (String) throws -> String) throws -> VaultRegistration {
        let (setup, code) = try begin(issuer: issuer, account: account)
        return try finish(setup, entered: confirm(code))
    }

    // This is a replacement, not pairing. A retry reopens only this device's
    // exact root. A lost final reply never causes a second account-wide reset.
    func recover(binding: VaultBinding, info: VaultRecoveryInfo, code: String, resume: Bool = false,
                 confirmReplacement: () throws -> Bool, activeDevices: () throws -> [String],
                 challenge: (String, String) throws -> VaultRecoveryChallenge,
                 replace: (VaultRecoveryProof) throws -> Void) throws -> String {
        try check(binding)
        var (root, authority) = try open(info, binding: binding, code: code)
        defer { root.resetBytes(in: 0..<root.count) }
        try ensure(try confirmReplacement(), .denied)
        try check(binding)
        let device: Store.Signer
        if resume {
            device = try LocalVaultRecord.reopen(root: root, binding: binding, store: store, nonce: info.id)
        } else {
            device = try Store.Signer()
        }
        let signer = device.publicPoint
        try ensure(signer != info.authority.signer)
        try check(binding)
        if resume {
            let active = try activeDevices()
            try check(binding)
            if active.contains(signer) {
                try ensure(active == [signer], .changed)
                return signer
            }
        }
        let request = try challenge(info.id, signer)
        try check(binding)
        try ensure(request.id == binding.vault && request.device == signer)
        _ = try Data(wire: request.nonce, count: 32)
        try current(request.expires)
        let message = try context("restore device", binding.scope + [info.authority.signer, signer, request.nonce,
                                                                      String(request.expires)])
        let signature = try authority.signature(for: message).rawRepresentation.wire
        let proof = try device.signature(message)
        if !resume {
            try check(binding)
            try LocalVaultRecord.enroll(root: root, signing: device, binding: binding,
                                        store: store, nonce: request.nonce)
        }
        try check(binding)
        try current(request.expires)
        try replace(VaultRecoveryProof(id: info.id, device: signer, nonce: request.nonce, signature: signature, proof: proof))
        try check(binding)
        try ensure(try activeDevices() == [signer], .changed)
        try check(binding)
        return signer
    }
}
