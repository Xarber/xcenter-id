// SPDX-License-Identifier: AGPL-3.0-only
// Only a trusted, foreground host may present or confirm this model. Never
// accept the comparison code or destination from a remote approval button.
import CryptoKit
import Foundation

struct VaultReview: Equatable {
    enum Purpose: Equatable {
        case temporaryRead(namespace: String)
        case enroll(writer: String)
    }

    let purpose: Purpose
    let request: VaultRequest
    let approver: String
    let comparison: String

    init(binding: VaultBinding, signer: String, request: VaultRequest, mode: String) throws {
        try current(request.expires)
        _ = try Data(wire: request.id, count: 32)
        _ = try P256.KeyAgreement.PublicKey(x963Representation: Data(wire: request.target, count: 65))
        _ = try P256.Signing.PublicKey(x963Representation: Data(wire: signer, count: 65))
        try ensure(request.target != signer)
        switch mode {
        case "web":
            try ensure(request.scope.count == 3)
            let namespace = request.scope[2]
            try ensure(try request.scope == binding.collection(namespace))
            purpose = .temporaryRead(namespace: namespace)
        case "device":
            try ensure(request.scope.count == 4 && request.scope.dropLast().elementsEqual(binding.scope))
            let writer = request.scope[3]
            try ensure(writer != signer && writer != request.target)
            _ = try P256.Signing.PublicKey(x963Representation: Data(wire: writer, count: 65))
            purpose = .enroll(writer: writer)
        default:
            throw VaultFailure.malformed
        }
        self.request = request
        approver = signer
        comparison = try request.fingerprint(approver: signer)
    }

    var mode: String {
        if case .enroll = purpose { return "device" }
        return "web"
    }
}

struct VaultRevokeChallenge: Decodable {
    let scope: [String]
    let target, nonce: String
    let expires: Int64
}
struct VaultRefusal: Encodable {
    let device, id, signature: String
}
struct VaultRemoval: Encodable {
    let device, nonce, signature: String
}
