// SPDX-License-Identifier: AGPL-3.0-only
// Internal to the signed native pilot. Run serially away from the UI thread.
// Nothing in this interface can sign arbitrary input or release a device key.
import Foundation
import CryptoKit

struct VaultHome {
    enum Access { case start, connect, replaceLocal, trusted }
    struct Device {
        let signer, code: String
        let created: Int64
    }
    let username: String
    let access: Access
    let me: String?
    let devices: [Device]
    let requests: [VaultReview]
}

private struct VaultState: Decodable {
    struct Member: Decodable { let signer: String; let created: Int64 }
    struct Request: Decodable {
        let id, target, mode: String
        let expires: Int64
        let scope: [String]
    }
    let account, username: String
    let vault: VaultRecoveryInfo?
    let devices: [Member]
    let requests: [Request]
    var signers: [String] { devices.map(\.signer) }

    func display(_ binding: VaultBinding) throws -> [VaultHome.Device] {
        try devices.map { member in
            _ = try P256.Signing.PublicKey(x963Representation: Data(wire: member.signer, count: 65))
            let bytes = try wireJSON(["xid-device-identifier-v1", binding.issuer, account, binding.vault, member.signer])
            let code = comparisonGroups(bytes)
            return VaultHome.Device(signer: member.signer, code: code, created: member.created)
        }
    }

    func reviews(_ binding: VaultBinding, _ signer: String) throws -> [VaultReview] {
        try ensure(signers.contains(signer) && Set(requests.map(\.id)).count == requests.count, .changed)
        return try requests.map { item in
            let request = VaultRequest(id: item.id, target: item.target, scope: item.scope, expires: item.expires)
            return try VaultReview(binding: binding, signer: signer, request: request, mode: item.mode)
        }
    }
}

private struct GrantReply: Decodable {
    let device, signature, requestId, target, mode: String
    let scope: [String]
    let expiry: Int64
    let packet: VaultPacket
    var grant: VaultGrant {
        VaultGrant(scope: scope, requestId: requestId, target: target, mode: mode, expiry: expiry, packet: packet)
    }
}

private struct VaultSaved: Decodable { let ok: Bool }
private struct VaultID: Decodable { let id: String; let device: String? }

final class VaultHost<Store: DeviceCustody> {
    private let remote: VaultChannel
    private let store: Store
    private var name: String?
    private var currentInfo: VaultRecoveryInfo?
    private var local: String?
    private var setup: VaultEnrollment<Store>.Setup?
    private var registration: VaultRegistration?
    private var pair: (sender: String, receiver: VaultPairing<Store>, request: VaultRequest, proof: String)?
    private var opened = false

    init(remote: VaultChannel, store: Store) {
        self.remote = remote
        self.store = store
    }

    func lock() {
        remote.close()
        cancel()
        registration = nil
        local = nil
        currentInfo = nil
        name = nil
    }

    func cancel() {
        setup = nil
        pair?.receiver.close()
        pair = nil
    }

    private func state(device: String? = nil, changing: Bool = false) throws -> VaultState {
        let data = try remote.call(.status, device.map { ["device": $0] } ?? [:], VaultState.self)
        try ensure(data.account == remote.account && !data.username.isEmpty && data.username.utf8.count <= 128 &&
                   (name == nil || name == data.username) && data.devices.count <= 8 && data.requests.count <= 10 &&
                   Set(data.signers).count == data.devices.count && (data.vault == nil) == data.devices.isEmpty &&
                   (device != nil || data.requests.isEmpty), .changed)
        if opened && !changing { try ensure(data.vault == currentInfo, .changed) }
        return data
    }

    private func binding(_ info: VaultRecoveryInfo) throws -> VaultBinding {
        try VaultBinding(issuer: remote.issuer, account: remote.account, vault: info.id)
    }

    private func enrollment() -> VaultEnrollment<Store> {
        VaultEnrollment(store: store) { [remote] b in
            try remote.check()
            return remote.issuer == b.issuer && remote.account == b.account
        }
    }

    // Only absence permits connection. A failed presence prompt never creates
    // a duplicate identity or discards an existing binding.
    func open() throws -> VaultHome {
        let data = try state(changing: registration != nil)
        if let registration {
            if let info = data.vault {
                try registration.confirm(info, devices: data.signers)
            } else {
                return try commit(registration)
            }
            self.registration = nil
        }
        name = data.username
        currentInfo = data.vault
        opened = true
        guard let info = data.vault else {
            return VaultHome(username: data.username, access: .start, me: nil, devices: [], requests: [])
        }
        let b = try binding(info)
        if local == nil {
            do {
                var bytes = try store.load(b.keyID)
                defer { bytes.resetBytes(in: 0..<bytes.count) }
                let record = try PropertyListDecoder().decode(LocalVaultRecord.self, from: bytes)
                try ensure(record.binding == b.keyID && record.root.count == 32, .changed)
                local = try Store.Signer(reference: record.reference).publicPoint
            } catch VaultFailure.missing { local = nil }
        }
        try remote.check()
        guard let signer = local, data.signers.contains(signer) else {
            return VaultHome(username: data.username, access: local == nil ? .connect : .replaceLocal,
                             me: nil, devices: [], requests: [])
        }
        let status = try state(device: signer)
        return try VaultHome(username: status.username, access: .trusted, me: signer, devices: status.display(b),
                             requests: status.reviews(b, signer))
    }

    func begin() throws -> String {
        try ensure(opened && currentInfo == nil && registration == nil && setup == nil)
        try ensure(try state().vault == nil, .changed)
        let (candidate, code) = try enrollment().begin(issuer: remote.issuer, account: remote.account)
        setup = candidate
        return code
    }

    private func commit(_ candidate: VaultRegistration) throws -> VaultHome {
        let response = try remote.call(.initialize, candidate, VaultID.self)
        try ensure(response.id == candidate.id, .changed)
        let data = try state(changing: true)
        guard let info = data.vault else { throw VaultFailure.changed }
        try candidate.confirm(info, devices: data.signers)
        registration = nil
        currentInfo = info
        local = candidate.device
        return try open()
    }

    func finish(code: String) throws -> VaultHome {
        guard let setup, registration == nil, try state().vault == nil else { throw VaultFailure.changed }
        let saved = try enrollment().finish(setup, entered: code)
        self.setup = nil
        registration = saved
        return try commit(saved)
    }

    func recover(code: String, confirmed: Bool) throws -> VaultHome {
        guard let info = currentInfo, confirmed, pair == nil else { throw VaultFailure.denied }
        let b = try binding(info), latest = try state()
        if let local { try ensure(!latest.signers.contains(local), .denied) }
        local = try enrollment().recover(binding: b, info: info, code: code, resume: local != nil,
            confirmReplacement: { confirmed }, activeDevices: { try self.state().signers },
            challenge: { id, device in
                try self.remote.call(.prepareRecovery, ["id": id, "device": device], VaultRecoveryChallenge.self)
            }, replace: { proof in
                let result = try self.remote.call(.recover, proof, VaultID.self)
                try ensure(result.id == info.id && result.device == proof.device, .changed)
            })
        return try open()
    }

    func connect(code: String) throws -> (comparison: String, expires: Int64) {
        guard let info = currentInfo, local == nil, pair == nil else { throw VaultFailure.denied }
        let b = try binding(info)
        let pin = code.filter { !$0.isWhitespace }.lowercased()
        let matched = try state().display(b).filter { $0.code.replacingOccurrences(of: " ", with: "") == pin }
        try ensure(matched.count == 1, .denied)
        let sender = matched[0].signer
        let receiver = try VaultPairing(binding: b, pinnedSigner: sender, custody: store)
        let request = try remote.call(.pair, ["target": receiver.target, "device": receiver.signer], VaultRequest.self)
        let comparison = try receiver.prepare(request)
        pair = (sender, receiver, request, try receiver.claim(confirmedFingerprint: comparison))
        return (comparison, request.expires)
    }

    func accept(confirmed: Bool) throws -> VaultHome {
        guard let pair, confirmed else { throw VaultFailure.denied }
        try current(pair.request.expires)
        try ensure(try state().signers.contains(pair.sender), .changed)
        let body = ["id": pair.request.id, "signature": pair.proof]
        let reply = try remote.call(.receive, body, GrantReply.self)
        defer { cancel() }
        try pair.receiver.receive(reply.grant, device: reply.device, signature: reply.signature) {
            try self.remote.check()
            return try self.state().signers.contains(pair.sender)
        }
        let finish = try remote.call(.claim, body, GrantReply.self)
        try ensure(finish.device == reply.device && finish.signature == reply.signature &&
                   finish.requestId == reply.requestId && finish.target == reply.target, .changed)
        local = pair.receiver.signer
        let result = try open()
        try ensure(result.me == local, .changed)
        return result
    }

    private func manager() throws -> VaultManager<Store> {
        guard let info = currentInfo, let local else { throw VaultFailure.denied }
        let b = try binding(info)
        try ensure(try state().signers.contains(local), .changed)
        return VaultManager(binding: b, signer: local, custody: store) { [remote] binding, device in
            try remote.check()
            return binding.keyID == b.keyID && device == local
        }
    }

    func decide(_ review: VaultReview, approve: Bool, finalGroup: String) throws -> VaultHome {
        let manager = try manager()
        func pending() throws -> VaultReview {
            let fresh = try state(device: manager.signer).reviews(manager.binding, manager.signer)
            guard let item = fresh.first(where: { $0.request.id == review.request.id }) else { throw VaultFailure.changed }
            return item
        }
        let saved: VaultSaved
        if approve {
            try ensure(finalGroup.utf8.count == 4 && finalGroup.lowercased() == String(review.comparison.suffix(4)), .denied)
            let proof = try manager.approve(review, compared: review.comparison, pending: pending)
            saved = try remote.call(.approve, proof, VaultSaved.self)
        } else {
            let refusal = try manager.decline(review, pending: pending)
            saved = try remote.call(.decline, refusal, VaultSaved.self)
        }
        try ensure(saved.ok, .changed)
        return try open()
    }

    func remove(target: String) throws -> VaultHome {
        let manager = try manager()
        try ensure(manager.signer != target && (try state()).signers.contains(target), .denied)
        let challenge = try remote.call(.prepareRemoval, ["device": manager.signer, "target": target], VaultRevokeChallenge.self)
        let proof = try manager.revoke(challenge, confirmedTarget: target)
        try ensure(try remote.call(.remove, proof, VaultSaved.self).ok, .changed)
        let home = try open()
        try ensure(!home.devices.contains { $0.signer == target }, .changed)
        return home
    }
}

extension VaultHost {
    func documents(after: String? = nil) throws -> VaultDocumentPage {
        try manager().documents(remote, after: after)
    }

    func saveDocument(name: String, size: Int, text: Bool, read: (Int) throws -> Data) throws -> VaultDocument {
        try manager().saveDocument(remote, name: name, size: size, text: text, read: read)
    }

    func readDocument(_ item: VaultDocument, consume: (Data) throws -> Void) throws {
        try manager().readDocument(remote, item, consume: consume)
    }

    func removeDocument(_ item: VaultDocument) throws {
        try manager().removeDocument(remote, item)
    }
}
