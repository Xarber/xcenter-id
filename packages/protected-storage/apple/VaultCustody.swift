// SPDX-License-Identifier: AGPL-3.0-only
import CryptoKit
import Foundation
import LocalAuthentication
import Security

protocol DeviceSigner {
    var publicPoint: String { get }
    var reference: Data { get }
    init() throws
    init(reference: Data) throws
    func signature(_ message: Data) throws -> String
}

protocol DeviceCustody {
    associatedtype Signer: DeviceSigner
    func add(_ id: String, data: Data) throws
    func load(_ id: String) throws -> Data
    func revision(_ id: String, index: String, check: VaultRevision) throws
    func forget(_ id: String) throws
}

// Never substitute a software signing key when secure hardware is unavailable.
struct AppleSigner: DeviceSigner {
    private let key: SecureEnclave.P256.Signing.PrivateKey
    var publicPoint: String { key.publicKey.x963Representation.wire }
    var reference: Data { key.dataRepresentation }

    init() throws {
        try ensure(SecureEnclave.isAvailable, .unavailable)
        guard let policy = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly,
                                                            [.privateKeyUsage], nil) else {
            throw VaultFailure.unavailable
        }
        key = try SecureEnclave.P256.Signing.PrivateKey(accessControl: policy)
    }

    init(reference: Data) throws {
        key = try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: reference)
    }

    func signature(_ message: Data) throws -> String {
        try key.signature(for: message).rawRepresentation.wire
    }
}

// One app-private, device-only Keychain record per binding. There is no
// synchronizable or filesystem fallback. Use this on a serial background
// executor after an explicit command on a trusted foreground surface.
struct AppleCustody: DeviceCustody {
    typealias Signer = AppleSigner

    private func query(_ id: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword,
         kSecAttrService: "it.xcenter.id.pilot.vault.v1",
         kSecAttrAccount: id,
         kSecAttrSynchronizable: false,
         kSecUseDataProtectionKeychain: true]
    }

    func add(_ id: String, data: Data) throws {
        guard let policy = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly,
                                                            [.userPresence], nil) else {
            throw VaultFailure.unavailable
        }
        var attributes = query(id)
        attributes[kSecValueData] = data
        attributes[kSecAttrAccessControl] = policy
        let result = SecItemAdd(attributes as CFDictionary, nil)
        if result == errSecDuplicateItem { throw VaultFailure.duplicate }
        try ensure(result == errSecSuccess, .unavailable)
    }

    func load(_ id: String) throws -> Data {
        let prompt = LAContext()
        defer { prompt.invalidate() }
        prompt.localizedReason = "Unlock your protected X-Center ID data on this device."
        var request = query(id)
        request[kSecUseAuthenticationContext] = prompt
        request[kSecMatchLimit] = kSecMatchLimitOne
        request[kSecReturnData] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        if status == errSecItemNotFound { throw VaultFailure.missing }
        guard status == errSecSuccess, let bytes = result as? Data else { throw VaultFailure.denied }
        return bytes
    }

    func revision(_ id: String, index: String, check: VaultRevision) throws {
        try AppleRevisions.apply(id, index, check)
    }

    func forget(_ id: String) throws {
        let result = SecItemDelete(query(id) as CFDictionary)
        try ensure(result == errSecSuccess || result == errSecItemNotFound, .unavailable)
        try AppleRevisions.forget(id)
    }
}
