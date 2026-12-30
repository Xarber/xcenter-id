// SPDX-License-Identifier: AGPL-3.0-only
// Only the signed native host has access to these in-memory values. Neither
// filenames nor digests enter the network, JS bridge or persistent UI state.
import Foundation
import CryptoKit

struct VaultDocument: Identifiable, Equatable, Sendable {
    static let block = 96 * 1024 - 16
    let id, name, hash: String
    let size: Int
    let text: Bool
    var count: Int { Self.blocks(size) }
    static func blocks(_ size: Int) -> Int { size / block + (size % block == 0 ? 0 : 1) }

    init(id: String, data: Data) throws {
        guard data.count <= 1008, let descriptor = String(data: data, encoding: .utf8) else { throw VaultFailure.malformed }
        let fields = descriptor.components(separatedBy: "\n")
        guard fields.count == 5, fields[0] == "XID1", let length = Int(fields[1]), length >= 0,
              fields[1] == String(length), length <= 999999 * Self.block, ["text", "binary"].contains(fields[3])
        else { throw VaultFailure.malformed }
        try ensure(id.range(of: "^doc_[a-f0-9]{32}_" + String(Self.blocks(length)) + "$", options: .regularExpression) != nil && marker(id))
        _ = try Data(wire: fields[2], count: 32)
        try Self.validate(name: fields[4])
        self.id = id
        name = fields[4]
        hash = fields[2]
        size = length
        text = fields[3] == "text"
    }

    static func validate(name: String) throws {
        try ensure(!name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && name.utf8.count <= 255 &&
                   ![".", ".."].contains(name) && !name.contains("/") && !name.contains("\\") &&
                   !name.unicodeScalars.contains { CharacterSet.controlCharacters.contains($0) }, .malformed)
    }

    static func descriptor(_ size: Int, _ hash: String, _ text: Bool, _ name: String) -> Data {
        Data(["XID1", String(size), hash, text ? "text" : "binary", name].joined(separator: "\n").utf8)
    }

    static func part(_ id: String, _ index: Int) -> String {
        "blk_" + id.dropFirst(4) + "_" + String(index)
    }
}

struct VaultDocumentPage: Sendable {
    let items: [VaultDocument]
    let after: String?
    let more: Bool
}

struct VaultDocumentWire: Decodable {
    let id: String?
    let revision: Int64
    let envelope: VaultEnvelope
}

struct VaultDocumentList: Decodable {
    let documents: [VaultDocumentWire]
    let more: Bool
}

struct VaultDocumentSaved: Decodable { let revision: Int64 }
struct VaultDocumentRemoved: Decodable { let ok: Bool }
