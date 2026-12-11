// SPDX-License-Identifier: AGPL-3.0-only
@preconcurrency import FileProvider
import Foundation

private struct Command: Decodable {
    let action: String
    let id: String
    let name: String?
    let port: UInt16?
    let credential: String?
    let containers: [String]?
}

private struct Connection: Encodable {
    let port: UInt16
    let credential: String
}

@main
struct Control {
    static func main() async {
        do {
            try await run()
        } catch {
            // Diagnostics must never contain a capability or private filename.
            let error = error as NSError
            FileHandle.standardError.write(Data("File Provider operation failed (\(error.domain) \(error.code)).\n".utf8))
            exit(1)
        }
    }

    private static func run() async throws {
        let input = try FileHandle.standardInput.readToEnd() ?? Data()
        guard input.count <= 65_536 else { throw CocoaError(.fileReadCorruptFile) }
        let command = try JSONDecoder().decode(Command.self, from: input)
        guard command.id.range(of: #"^xid-[a-f0-9]{64}$"#, options: .regularExpression) != nil,
              let group = Bundle.main.object(forInfoDictionaryKey: "XIDFileProviderGroup") as? String,
              let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
        else { throw CocoaError(.fileWriteNoPermission) }
        let domains = directory.appendingPathComponent("Domains", isDirectory: true)
        try FileManager.default.createDirectory(at: domains, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        let configuration = domains.appendingPathComponent(command.id + ".json")
        let identifier = NSFileProviderDomainIdentifier(rawValue: command.id)

        switch command.action {
        case "list":
            let identifiers = try await NSFileProviderManager.domains().map(\.identifier.rawValue)
            FileHandle.standardOutput.write(try JSONEncoder().encode(identifiers))
        case "connect":
            guard let name = command.name, !name.isEmpty, name.count <= 25,
                  let port = command.port, port > 0,
                  let credential = command.credential,
                  credential.range(of: #"^[a-zA-Z0-9_-]{43}$"#, options: .regularExpression) != nil
            else { throw CocoaError(.fileWriteInvalidFileName) }
            let data = try JSONEncoder().encode(Connection(port: port, credential: credential))
            try data.write(to: configuration, options: [.atomic])
            try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: configuration.path)
            let domain = NSFileProviderDomain(identifier: identifier, displayName: name)
            do { try await NSFileProviderManager.add(domain) }
            catch {
                try? FileManager.default.removeItem(at: configuration)
                throw error
            }
        case "offline", "remove", "signal", "location":
            let domain = try await NSFileProviderManager.domains().first { $0.identifier == identifier }
            if ["remove", "offline"].contains(command.action), FileManager.default.fileExists(atPath: configuration.path) {
                try FileManager.default.removeItem(at: configuration)
            }
            guard let domain else { return }
            if command.action == "remove" {
                // Leave any edits that haven't synced in the location selected by macOS.
                _ = try await NSFileProviderManager.remove(domain, mode: .preserveDirtyUserData)
            } else if command.action == "location", let manager = NSFileProviderManager(for: domain) {
                let url = try await manager.getUserVisibleURL(for: .rootContainer)
                FileHandle.standardOutput.write(try JSONEncoder().encode(url.path))
            } else if command.action == "signal", let manager = NSFileProviderManager(for: domain) {
                let roots: [NSFileProviderItemIdentifier] = [.rootContainer, .workingSet]
                for root in roots { try await manager.signalEnumerator(for: root) }
                for parent in (command.containers ?? []).prefix(16) {
                    try await manager.signalEnumerator(for: .init(rawValue: parent))
                }
            }
        default: throw CocoaError(.featureUnsupported)
        }
    }
}
