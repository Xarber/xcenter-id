// SPDX-License-Identifier: AGPL-3.0-only
import Combine
import Foundation

private typealias AppleHost = VaultHost<AppleCustody>

enum VaultPage {
    case documents(VaultDocumentPage), document(VaultDocument), deleteDocument(VaultDocument), receipt(VaultText)
    case overview, key(String), verify, connect, compare(String, Int64), code(String)
    case recovery, replace, decision(VaultReview), remove(VaultHome.Device), closed
}

private enum VaultUpdate {
    case active(VaultHome)
    case show(VaultPage)
    case problem(VaultText)
    case lock(VaultText)
}

// The mutable host is constructed for one foreground session. Only this
// private serial queue can access it. Closing the channel is thread-safe and
// invalidates any queued operation before its result can reach the screen.
private final class VaultWorker: @unchecked Sendable {
    private let queue = DispatchQueue(label: "it.xcenter.id.pilot.vault", qos: .userInitiated)
    private let host: AppleHost
    private let channel: AppleVaultChannel

    init(_ channel: AppleVaultChannel) {
        self.channel = channel
        host = AppleHost(remote: channel, store: AppleCustody())
    }

    func close() {
        channel.close()
        queue.async { self.host.lock() }
    }

    func cancel() { queue.async { self.host.cancel() } }

    func submit(_ action: @Sendable @escaping (AppleHost) throws -> VaultUpdate,
                finished: @escaping @MainActor @Sendable (VaultUpdate) -> Void) {
        queue.async {
            let update: VaultUpdate
            do {
                try self.channel.check()
                let result = try action(self.host)
                try self.channel.check()
                update = result
            } catch VaultFailure.expired { update = .lock(.expired) }
            catch VaultFailure.denied { update = .lock(.expired) }
            catch VaultFailure.changed { update = .lock(.changed) }
            catch VaultFailure.missing { update = .problem(.needApproval) }
            catch { update = .problem(.failed) }
            DispatchQueue.main.async { finished(update) }
        }
    }
}

@MainActor
final class VaultScreenModel: ObservableObject {
    @Published private(set) var home: VaultHome?
    @Published private(set) var page = VaultPage.overview
    @Published private(set) var busy = false
    @Published private(set) var error: VaultText?
    @Published var input = ""
    private let worker: VaultWorker
    private var locked = false

    init(channel: AppleVaultChannel) { worker = VaultWorker(channel) }
    deinit { worker.close() }

    func close(_ reason: VaultText? = nil) {
        guard !locked else { return }
        locked = true
        worker.close()
        page = .closed
        home = nil
        input = ""
        error = reason
        busy = false
    }

    func show(_ destination: VaultPage) {
        guard !busy && !locked else { return }
        page = destination
        input = ""
        error = nil
    }

    func cancel() {
        guard !busy && !locked else { return }
        worker.cancel()
        show(.overview)
    }

    private func run(_ action: @escaping @Sendable (AppleHost) throws -> VaultUpdate) {
        guard !locked && !busy else { return }
        busy = true
        error = nil
        input = ""
        worker.submit(action) { [weak self] update in
            guard let self, !self.locked else { return }
            self.busy = false
            switch update {
            case .active(let home):
                self.home = home
                self.show(.overview)
            case .show(let target): self.show(target)
            case .problem(let message): self.error = message
            case .lock(let reason): self.close(reason)
            }
        }
    }

    func refresh() { run { .active(try $0.open()) } }
    func begin() { run { .show(.key(try $0.begin())) } }
    func verify() { run { [input] in .active(try $0.finish(code: input)) } }
    func pair() {
        run { [input] host in
            let value = try host.connect(code: input)
            return .show(.compare(value.comparison, value.expires))
        }
    }
    func accept() { run { .active(try $0.accept(confirmed: true)) } }
    func restore() { run { [input] in .active(try $0.recover(code: input, confirmed: true)) } }
    func remove(_ device: VaultHome.Device) { run { .active(try $0.remove(target: device.signer)) } }
    func decide(_ review: VaultReview, _ approve: Bool) {
        if approve && input.lowercased() != String(review.comparison.suffix(4)) {
            input = ""
            error = .mismatch
            return
        }
        run { [input] in .active(try $0.decide(review, approve: approve, finalGroup: input)) }
    }
}

extension VaultScreenModel {
    func files(after: String? = nil) {
        run { .show(.documents(try $0.documents(after: after))) }
    }

    private func transfer(_ task: @Sendable @escaping (AppleHost) throws -> VaultText) {
        run { host in
            do {
                let message = try task(host)
                if case .fileFailed = message { return .problem(message) }
                return .show(.receipt(message))
            }
            catch let failure as VaultFailure { throw failure }
            catch { return .problem(.fileFailed) }
        }
    }

    func delete(_ item: VaultDocument) {
        transfer { host in try host.removeDocument(item); return .fileDeleted }
    }

    func importFile(_ file: URL) {
        transfer { host in
            guard file.isFileURL, file.startAccessingSecurityScopedResource() else { return .fileFailed }
            defer { file.stopAccessingSecurityScopedResource() }
            let resource = try file.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .isSymbolicLinkKey])
            guard resource.isRegularFile == true, resource.isSymbolicLink != true, let size = resource.fileSize else { return .fileFailed }
            let handle = try FileHandle(forReadingFrom: file)
            defer { try? handle.close() }
            _ = try host.saveDocument(name: file.lastPathComponent, size: size, text: false) { count in
                var next = Data()
                while next.count < count, let bytes = try handle.read(upToCount: count - next.count), !bytes.isEmpty {
                    next.append(bytes)
                }
                return next
            }
            return .fileSaved
        }
    }

    func exportFile(_ item: VaultDocument, to folder: URL) {
        transfer { host in
            guard folder.isFileURL, folder.startAccessingSecurityScopedResource() else { return .fileFailed }
            defer { folder.stopAccessingSecurityScopedResource() }
            let resource = try folder.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
            guard resource.isDirectory == true, resource.isSymbolicLink != true else { return .fileFailed }
            try VaultDocument.validate(name: item.name)
            let temporary = folder.appendingPathComponent(".xid-" + UUID().uuidString)
            let target = folder.appendingPathComponent(item.name, isDirectory: false)
            let files = FileManager.default
            guard !files.fileExists(atPath: target.path) else { return .fileFailed }
            #if os(iOS)
            try Data().write(to: temporary, options: [.withoutOverwriting, .completeFileProtection])
            #else
            try Data().write(to: temporary, options: [.withoutOverwriting])
            #endif
            defer { try? files.removeItem(at: temporary) }
            let handle = try FileHandle(forWritingTo: temporary)
            do {
                try host.readDocument(item) { try handle.write(contentsOf: $0) }
                try handle.synchronize()
                try handle.close()
            } catch {
                try? handle.close()
                throw error
            }
            try files.moveItem(at: temporary, to: target)
            return .fileSaved
        }
    }
}
