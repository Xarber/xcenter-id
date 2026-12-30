// SPDX-License-Identifier: AGPL-3.0-only
import CryptoKit
import Foundation
import Security

// Derive a device-local index. Never write a namespace, object name or data
// digest to the OS store. The fingerprint covers the exact sealed envelope.
enum VaultRevision {
    case absent
    case preparing(Int64)
    case observed(Int64, VaultEnvelope)

    static func index(_ key: SymmetricKey, _ fields: [String]) throws -> String {
        let input = try context("native revision", fields)
        return Data(HMAC<SHA256>.authenticationCode(for: input, using: key)).wire
    }

    private struct Floor: Codable {
        let revision: Int64
        let fingerprint: String
    }

    // nil means accept with no local mutation. A draft cannot advance a floor.
    func transition(from previous: Data?) throws -> Data? {
        let current = try previous.map { try PropertyListDecoder().decode(Floor.self, from: $0) }
        let floor = current?.revision ?? 0
        if let current {
            try ensure((1...9_007_199_254_740_991).contains(floor), .malformed)
            _ = try Data(wire: current.fingerprint, count: 32)
        }
        switch self {
        case .absent:
            try ensure(current == nil, .changed)
        case .preparing(let revision):
            try ensure(revision == floor + 1, .changed)
        case .observed(let revision, let envelope):
            let mark = digest(try context("native sealed object", [envelope.iv, envelope.data]))
            try ensure(revision > floor || (revision == floor && current?.fingerprint == mark), .changed)
            if revision > floor {
                return try PropertyListEncoder().encode(Floor(revision: revision, fingerprint: mark))
            }
        }
        return nil
    }
}

// Single trusted app process. Keep the compare/update together even with
// multiple manager instances. No extension access group or cloud sync.
enum AppleRevisions {
    private static let lock = NSLock()

    private static func query(_ id: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword,
         kSecAttrService: "it.xcenter.id.pilot.revisions.v1." + id,
         kSecAttrSynchronizable: false,
         kSecUseDataProtectionKeychain: true]
    }

    static func apply(_ id: String, _ index: String, _ change: VaultRevision) throws {
        lock.lock()
        defer { lock.unlock() }
        var record = query(id)
        record[kSecAttrAccount] = index
        var request = record
        request[kSecMatchLimit] = kSecMatchLimitOne
        request[kSecReturnData] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        let previous: Data?
        if status == errSecItemNotFound {
            previous = nil
        } else {
            guard status == errSecSuccess, let value = result as? Data else { throw VaultFailure.unavailable }
            previous = value
        }
        guard let bytes = try change.transition(from: previous) else { return }
        if previous == nil {
            record[kSecAttrAccessible] = kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly
            record[kSecValueData] = bytes
            try ensure(SecItemAdd(record as CFDictionary, nil) == errSecSuccess, .unavailable)
        } else {
            let update = [kSecValueData: bytes] as CFDictionary
            try ensure(SecItemUpdate(record as CFDictionary, update) == errSecSuccess, .unavailable)
        }
    }

    static func forget(_ id: String) throws {
        lock.lock()
        defer { lock.unlock() }
        let status = SecItemDelete(query(id) as CFDictionary)
        try ensure(status == errSecSuccess || status == errSecItemNotFound, .unavailable)
    }
}
