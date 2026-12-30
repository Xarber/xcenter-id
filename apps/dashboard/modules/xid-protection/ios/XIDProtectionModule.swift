// SPDX-License-Identifier: AGPL-3.0-only
import CryptoKit
import ExpoModulesCore
import Foundation
import SwiftUI
import UIKit

// Only an opaque challenge, a capability flag and a presentation result
// cross the Expo boundary. There is deliberately no key, content, signature,
// destination, account, authorization or approval argument on any method.
private final class ProtectedPresentation: @unchecked Sendable {
    private let guardLock = NSLock()
    private var sequence: UInt64 = 0
    private var proof: Data?
    private var channel: AppleVaultChannel?
    @MainActor private weak var screen: UIViewController?
    private static let issuer = "https://id.xcenter.it"

    func begin() throws -> String {
        try ensure(SecureEnclave.isAvailable, .unavailable)
        let bytes = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
        return try guardLock.withLock {
            if channel?.isOpen == true { throw VaultFailure.denied }
            sequence &+= 1
            proof = bytes
            return digest(bytes)
        }
    }

    func close() {
        let (old, generation) = guardLock.withLock {
            sequence &+= 1
            proof = nil
            let old = channel
            channel = nil
            return (old, sequence)
        }
        old?.close()
        DispatchQueue.main.async { [weak self] in
            guard let self, self.current(generation) else { return }
            self.screen?.dismiss(animated: false)
            self.screen = nil
        }
    }

    private func current(_ value: UInt64) -> Bool { guardLock.withLock { sequence == value } }

    func redeem() throws -> AppleVaultChannel {
        var (verifier, generation) = try guardLock.withLock {
            guard let data = proof else { throw VaultFailure.expired }
            proof = nil
            return (data, sequence)
        }
        defer { verifier.resetBytes(in: 0..<verifier.count) }
        let ticket = generation
        let result = try AppleVaultChannel.redeem(issuer: Self.issuer, verifier: verifier) { [weak self] in
            self?.current(ticket) == true
        }
        try guardLock.withLock {
            try ensure(sequence == ticket, .expired)
            channel = result
        }
        return result
    }

    @MainActor func present(_ remote: AppleVaultChannel, from presenter: UIViewController?) throws {
        try remote.check()
        guard let presenter, presenter.presentedViewController == nil,
              presenter.viewIfLoaded?.window?.windowScene?.activationState == .foregroundActive,
              screen?.presentingViewController == nil else { throw VaultFailure.unavailable }
        let host = UIHostingController(rootView: ProtectedDeviceScreen(channel: remote))
        host.modalPresentationStyle = .fullScreen
        host.isModalInPresentation = true
        screen = host
        presenter.present(host, animated: !UIAccessibility.isReduceMotionEnabled)
    }
}

public final class XIDProtectionModule: Module {
    private let presentation = ProtectedPresentation()

    public func definition() -> ModuleDefinition {
        Name("XIDProtection")

        Function("supported") { SecureEnclave.isAvailable }

        AsyncFunction("challenge") { () -> String in
            try self.presentation.begin()
        }
        AsyncFunction("present") { [weak self] (promise: Promise) in
            guard let self else { promise.resolve(false); return }
            do {
                let channel = try self.presentation.redeem()
                DispatchQueue.main.async { [weak self = self] in
                    guard let self else { channel.close(); promise.resolve(false); return }
                    do {
                        try self.presentation.present(channel, from: self.appContext?.utilities?.currentViewController())
                        promise.resolve(true)
                    } catch { channel.close(); promise.resolve(false) }
                }
            } catch { promise.resolve(false) }
        }
        Function("lock") { self.presentation.close() }
        OnAppEntersBackground { self.presentation.close() }
        OnDestroy { self.presentation.close() }
    }
}
