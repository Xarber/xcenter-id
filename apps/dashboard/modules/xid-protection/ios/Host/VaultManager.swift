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

// Reuse the custody and object protocol for private files. A manifest is
// immutable, commits last and pins the order, aggregate size and digest.
extension VaultManager {
    private func documentProof(_ device: Store.Signer, _ purpose: String, _ fields: [String]) throws -> String {
        try device.signature(context("document " + purpose, binding.collection("private") + fields))
    }

    private func decodeDocument(_ id: String, _ wire: VaultDocumentWire, _ key: SymmetricKey) throws -> VaultDocument {
        try ensure(wire.revision == 1 && (wire.id == nil || wire.id == id))
        let scope = try binding.object("private", id, 1)
        var data = try wire.envelope.open(key: key, aad: context("object", scope))
        defer { data.resetBytes(in: data.indices) }
        let item = try VaultDocument(id: id, data: data)
        try check(key, "private", id, .observed(1, wire.envelope))
        return item
    }

    func documents(_ remote: VaultChannel, after: String?) throws -> VaultDocumentPage {
        try operate(binding.collection("private")) { key, device in
            let cursor = after ?? ""
            let signature = try documentProof(device, "list", [after ?? "first"])
            let page = try remote.call(.listDocuments, ["device": signer, "after": cursor, "signature": signature], VaultDocumentList.self)
            try ensure(page.documents.count <= 8 && (!page.more || page.documents.count == 8))
            var previous = cursor
            let items = try page.documents.map { row -> VaultDocument in
                guard let id = row.id, id > previous else { throw VaultFailure.malformed }
                previous = id
                return try decodeDocument(id, row, key)
            }
            return VaultDocumentPage(items: items, after: after, more: page.more)
        }
    }

    private func fetchDocument(_ remote: VaultChannel, _ device: Store.Signer, _ id: String) throws -> VaultDocumentWire {
        let signature = try documentProof(device, "read", [id])
        let record = try remote.call(.readObject, ["id": id, "device": signer, "signature": signature], VaultDocumentWire.self)
        try ensure(record.revision == 1)
        return record
    }

    private func verifyDocument(_ remote: VaultChannel, _ item: VaultDocument, _ key: SymmetricKey,
                                _ device: Store.Signer, _ consume: (Data) throws -> Void) throws {
        let header = try fetchDocument(remote, device, item.id)
        try ensure(try decodeDocument(item.id, header, key) == item, .changed)
        var hash = SHA256()
        var left = item.size
        for index in 0..<item.count {
            let id = VaultDocument.part(item.id, index)
            let row = try fetchDocument(remote, device, id)
            let scope = try binding.object("private", id, 1)
            var bytes = try row.envelope.open(key: key, aad: context("object", scope), exactSize: min(VaultDocument.block, left))
            defer { bytes.resetBytes(in: bytes.indices) }
            left -= bytes.count
            hash.update(data: bytes)
            try consume(bytes)
        }
        try ensure(left == 0 && Data(hash.finalize()).wire == item.hash, .changed)
    }

    func readDocument(_ remote: VaultChannel, _ item: VaultDocument, consume: (Data) throws -> Void) throws {
        try operate(binding.collection("private")) { key, device in
            try verifyDocument(remote, item, key, device, consume)
        }
    }

    func saveDocument(_ remote: VaultChannel, name: String, size: Int, text: Bool,
                      read: (Int) throws -> Data) throws -> VaultDocument {
        try VaultDocument.validate(name: name)
        try ensure(size >= 0 && size <= 999999 * VaultDocument.block, .malformed)
        let count = VaultDocument.blocks(size)
        let id = "doc_" + UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "") + "_" + String(count)
        return try operate(binding.collection("private")) { key, device in
            func save(_ object: String, _ data: Data) throws {
                try remote.check()
                let scope = try binding.object("private", object, 1)
                let envelope = try VaultEnvelope(sealing: data, key: key, aad: context("object", scope))
                let signature = try device.signature(context("object write", scope + [envelope.iv, envelope.data]))
                let body = VaultWrite(namespace: "private", id: object, revision: 1, envelope: envelope, device: signer, signature: signature)
                try ensure(try remote.call(.storeObject, body, VaultDocumentSaved.self).revision == 1)
            }
            try check(key, "private", id, .preparing(1))
            var hash = SHA256()
            var left = size
            for index in 0..<count {
                let length = min(left, VaultDocument.block)
                var bytes = try read(length)
                defer { bytes.resetBytes(in: bytes.indices) }
                try ensure(bytes.count == length, .changed)
                hash.update(data: bytes)
                try save(VaultDocument.part(id, index), bytes)
                left -= length
            }
            try ensure(try read(1).isEmpty, .changed)
            var descriptor = VaultDocument.descriptor(size, Data(hash.finalize()).wire, text, name)
            defer { descriptor.resetBytes(in: descriptor.indices) }
            let item = try VaultDocument(id: id, data: descriptor)
            try save(id, descriptor)
            try verifyDocument(remote, item, key, device) { _ in }
            return item
        }
    }

    func removeDocument(_ remote: VaultChannel, _ item: VaultDocument) throws {
        try operate(binding.collection("private")) { key, device in
            let current = try fetchDocument(remote, device, item.id)
            try ensure(try decodeDocument(item.id, current, key) == item, .changed)
            let signature = try documentProof(device, "remove", [item.id, "1", current.envelope.iv, current.envelope.data])
            let reply = try remote.call(.removeDocument, ["id": item.id, "device": signer, "signature": signature], VaultDocumentRemoved.self)
            try ensure(reply.ok, .changed)
        }
    }
}
