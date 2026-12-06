// SPDX-License-Identifier: AGPL-3.0-only
@preconcurrency import FileProvider
import Foundation
import UniformTypeIdentifiers

private func providerError(_ code: NSFileProviderError.Code) -> NSError {
    NSError(domain: NSFileProviderErrorDomain, code: code.rawValue)
}

private extension NSFileProviderItemIdentifier {
    var brokerID: String {
        switch self {
        case .rootContainer: "root"
        case .workingSet: "working-set"
        default: rawValue
        }
    }

    init(brokerID: String) {
        self = brokerID == "root" ? .rootContainer : Self(rawValue: brokerID)
    }
}

private struct Descriptor: Decodable, Sendable {
    let id: String
    let parent: String
    let name: String
    let directory: Bool
    let size: Int64
    let modified: Double?
    let metadataVersion: String
    let contentVersion: String
    let canCreate: Bool?
    let canReplace: Bool?
    let canRename: Bool?
    let canReparent: Bool?
    let canDelete: Bool?
}

private final class ProviderItem: NSObject, NSFileProviderItem {
    let descriptor: Descriptor
    init(_ descriptor: Descriptor) { self.descriptor = descriptor }

    var itemIdentifier: NSFileProviderItemIdentifier { .init(brokerID: descriptor.id) }
    var parentItemIdentifier: NSFileProviderItemIdentifier { .init(brokerID: descriptor.parent) }
    var filename: String { descriptor.name }
    var contentType: UTType {
        if descriptor.directory { return .folder }
        let suffix = (filename as NSString).pathExtension
        return suffix.isEmpty ? .data : UTType(filenameExtension: suffix) ?? .data
    }
    var capabilities: NSFileProviderItemCapabilities {
        var capabilities: NSFileProviderItemCapabilities = [.allowsReading]
        if descriptor.directory { capabilities.insert(.allowsContentEnumerating) }
        if descriptor.canCreate == true { capabilities.insert(.allowsAddingSubItems) }
        if descriptor.canReplace == true { capabilities.insert(.allowsWriting) }
        if descriptor.canRename == true { capabilities.insert(.allowsRenaming) }
        if descriptor.canReparent == true { capabilities.insert(.allowsReparenting) }
        if descriptor.canDelete == true { capabilities.insert(.allowsDeleting) }
        return capabilities
    }
    var documentSize: NSNumber? { descriptor.directory ? nil : NSNumber(value: descriptor.size) }
    var contentModificationDate: Date? { descriptor.modified.map { Date(timeIntervalSince1970: $0 / 1000) } }
    var itemVersion: NSFileProviderItemVersion {
        .init(contentVersion: Data(descriptor.contentVersion.utf8), metadataVersion: Data(descriptor.metadataVersion.utf8))
    }
}

private struct Snapshot: Decodable, Sendable {
    let items: [Descriptor]
    let anchor: String
}

private struct Changes: Decodable, Sendable {
    let updates: [Descriptor]
    let deletions: [String]
    let anchor: String
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

private struct Broker: Sendable {
    struct Connection: Decodable {
        let port: UInt16
        let credential: String
    }

    let domain: String
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCache = nil
        config.timeoutIntervalForRequest = 25
        return URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
    }()

    private func request(_ route: String, id: String, extra: [URLQueryItem] = []) throws -> URLRequest {
        guard domain.range(of: #"^[a-zA-Z0-9_-]{1,128}$"#, options: .regularExpression) != nil,
              let group = Bundle.main.object(forInfoDictionaryKey: "XIDFileProviderGroup") as? String,
              let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
        else { throw providerError(.notAuthenticated) }
        let url = directory.appendingPathComponent("Domains", isDirectory: true).appendingPathComponent(domain + ".json")
        guard let data = try? Data(contentsOf: url),
              let connection = try? JSONDecoder().decode(Connection.self, from: data),
              connection.port > 0,
              connection.credential.range(of: #"^[a-zA-Z0-9_-]{43}$"#, options: .regularExpression) != nil
        else { throw providerError(.notAuthenticated) }
        var components = URLComponents()
        components.scheme = "http"
        components.host = "127.0.0.1"
        components.port = Int(connection.port)
        components.path = route
        components.queryItems = [URLQueryItem(name: "id", value: id)] + extra
        guard let endpoint = components.url else { throw providerError(.serverUnreachable) }
        var request = URLRequest(url: endpoint)
        request.setValue("Bearer " + connection.credential, forHTTPHeaderField: "Authorization")
        return request
    }

    private func validate(_ response: URLResponse) throws {
        switch (response as? HTTPURLResponse)?.statusCode {
        case 200: return
        case 401, 403: throw providerError(.notAuthenticated)
        case 404: throw providerError(.noSuchItem)
        case 410: throw providerError(.syncAnchorExpired)
        case 409: throw providerError(.cannotSynchronize)
        default: throw providerError(.serverUnreachable)
        }
    }

    func read<T: Decodable>(_ route: String, id: String, extra: [URLQueryItem] = []) async throws -> T {
        let (data, response) = try await Self.session.data(for: request(route, id: id, extra: extra))
        try validate(response)
        return try JSONDecoder().decode(T.self, from: data)
    }

    func write<T: Decodable>(_ route: String, method: String, id: String, fields: [URLQueryItem], file: URL? = nil) async throws -> T {
        var request = try request(route, id: id, extra: fields)
        request.httpMethod = method
        let result: (Data, URLResponse)
        if let file {
            let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize
            guard let size else { throw CocoaError(.fileReadUnknown) }
            request.setValue(String(size), forHTTPHeaderField: "Content-Length")
            result = try await Self.session.upload(for: request, fromFile: file)
        } else {
            request.setValue("0", forHTTPHeaderField: "Content-Length")
            result = try await Self.session.data(for: request)
        }
        try validate(result.1)
        return try JSONDecoder().decode(T.self, from: result.0)
    }

    func fetch(_ item: Descriptor, into directory: URL) async throws -> URL {
        let version = URLQueryItem(name: "version", value: item.contentVersion)
        let (temporary, response) = try await Self.session.download(for: request("/content", id: item.id, extra: [version]))
        defer { try? FileManager.default.removeItem(at: temporary) }
        try validate(response)
        let size = try temporary.resourceValues(forKeys: [.fileSizeKey]).fileSize
        guard size.map(Int64.init) == item.size else { throw providerError(.cannotSynchronize) }
        try Task.checkCancellation()
        let destination = directory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.moveItem(at: temporary, to: destination)
        return destination
    }
}

// File Provider supplies each observer and completion handler for one request.
// We hand it to exactly one asynchronous operation and never store or share it.
private struct SystemReply<Value>: @unchecked Sendable {
    let value: Value
    init(_ value: Value) { self.value = value }
}

private final class Enumerator: NSObject, NSFileProviderEnumerator {
    let broker: Broker
    let parent: String

    init(broker: Broker, parent: String) {
        self.broker = broker
        self.parent = parent
    }

    func invalidate() {}

    func enumerateItems(for observer: NSFileProviderEnumerationObserver, startingAt page: NSFileProviderPage) {
        let reply = SystemReply(observer)
        let broker = self.broker, parent = self.parent
        let pageData = page.rawValue
        Task {
            let observer = reply.value
            do {
                guard pageData == (NSFileProviderPage.initialPageSortedByDate as Data) || pageData == (NSFileProviderPage.initialPageSortedByName as Data) else {
                    throw providerError(.pageExpired)
                }
                let snapshot: Snapshot = try await broker.read("/snapshot", id: parent)
                observer.didEnumerate(snapshot.items.map(ProviderItem.init))
                observer.finishEnumerating(upTo: nil)
            } catch { observer.finishEnumeratingWithError(error) }
        }
    }

    func enumerateChanges(for observer: NSFileProviderChangeObserver, from anchor: NSFileProviderSyncAnchor) {
        let reply = SystemReply(observer)
        let broker = self.broker, parent = self.parent
        let value = String(decoding: anchor.rawValue, as: UTF8.self)
        Task {
            let observer = reply.value
            do {
                let changes: Changes = try await broker.read("/changes", id: parent, extra: [.init(name: "anchor", value: value)])
                observer.didUpdate(changes.updates.map(ProviderItem.init))
                observer.didDeleteItems(withIdentifiers: changes.deletions.map(NSFileProviderItemIdentifier.init(brokerID:)))
                observer.finishEnumeratingChanges(upTo: .init(Data(changes.anchor.utf8)), moreComing: false)
            } catch { observer.finishEnumeratingWithError(error) }
        }
    }

    func currentSyncAnchor(completionHandler: @escaping (NSFileProviderSyncAnchor?) -> Void) {
        let reply = SystemReply(completionHandler)
        let broker = self.broker, parent = self.parent
        Task {
            let snapshot: Snapshot? = try? await broker.read("/snapshot", id: parent)
            reply.value(snapshot.map { .init(Data($0.anchor.utf8)) })
        }
    }
}

private struct EmptyReply: Decodable {}

private func versionFields(_ version: NSFileProviderItemVersion) -> [URLQueryItem] {
    [URLQueryItem(name: "version", value: String(decoding: version.contentVersion, as: UTF8.self)),
     URLQueryItem(name: "metadata", value: String(decoding: version.metadataVersion, as: UTF8.self))]
}

@objc(XIDFileProvider)
final class XIDFileProvider: NSObject, NSFileProviderReplicatedExtension {
    private let domain: NSFileProviderDomain
    private let broker: Broker

    required init(domain: NSFileProviderDomain) {
        self.domain = domain
        self.broker = Broker(domain: domain.identifier.rawValue)
    }

    func invalidate() {}

    func enumerator(for containerItemIdentifier: NSFileProviderItemIdentifier, request: NSFileProviderRequest) throws -> any NSFileProviderEnumerator {
        Enumerator(broker: broker, parent: containerItemIdentifier.brokerID)
    }

    func item(for identifier: NSFileProviderItemIdentifier, request: NSFileProviderRequest,
              completionHandler: @escaping (NSFileProviderItem?, Error?) -> Void) -> Progress {
        let progress = Progress(totalUnitCount: 1)
        let reply = SystemReply(completionHandler)
        let broker = self.broker, id = identifier.brokerID
        let task = Task {
            let completionHandler = reply.value
            do {
                let value: Descriptor = try await broker.read("/item", id: id)
                progress.completedUnitCount = 1
                completionHandler(ProviderItem(value), nil)
            } catch { completionHandler(nil, error) }
        }
        progress.cancellationHandler = { task.cancel() }
        return progress
    }

    func fetchContents(for identifier: NSFileProviderItemIdentifier, version: NSFileProviderItemVersion?,
                       request: NSFileProviderRequest, completionHandler: @escaping (URL?, NSFileProviderItem?, Error?) -> Void) -> Progress {
        let progress = Progress(totalUnitCount: 1)
        let reply = SystemReply(completionHandler)
        let broker = self.broker, id = identifier.brokerID
        let domain = SystemReply(self.domain)
        let requestedContentVersion = version?.contentVersion
        let task = Task {
            let completionHandler = reply.value
            do {
                let value: Descriptor = try await broker.read("/item", id: id)
                let item = ProviderItem(value)
                if let requestedContentVersion, requestedContentVersion != item.itemVersion.contentVersion {
                    throw providerError(.cannotSynchronize)
                }
                guard let manager = NSFileProviderManager(for: domain.value) else { throw providerError(.serverUnreachable) }
                let url = try await broker.fetch(value, into: manager.temporaryDirectoryURL())
                progress.completedUnitCount = 1
                completionHandler(url, item, nil)
            } catch { completionHandler(nil, nil, error) }
        }
        progress.cancellationHandler = { task.cancel() }
        return progress
    }

    func createItem(basedOn itemTemplate: NSFileProviderItem, fields: NSFileProviderItemFields, contents: URL?,
                    options: NSFileProviderCreateItemOptions, request: NSFileProviderRequest,
                    completionHandler: @escaping (NSFileProviderItem?, NSFileProviderItemFields, Bool, Error?) -> Void) -> Progress {
        let progress = Progress(totalUnitCount: 1)
        let parent = itemTemplate.parentItemIdentifier.brokerID
        let directory = itemTemplate.contentType == .folder
        if itemTemplate.contentType == .symbolicLink {
            completionHandler(nil, fields, false, CocoaError(.fileWriteUnsupportedScheme))
            return progress
        }
        guard directory || contents != nil else {
            completionHandler(nil, [], false, CocoaError(.fileWriteUnsupportedScheme))
            return progress
        }
        let query = [URLQueryItem(name: "name", value: itemTemplate.filename),
                     URLQueryItem(name: "directory", value: directory ? "1" : "0")]
        let reply = SystemReply(completionHandler)
        let broker = self.broker
        let task = Task {
            let completionHandler = reply.value
            do {
                let item: Descriptor = try await broker.write("/create", method: "POST", id: parent, fields: query, file: contents)
                progress.completedUnitCount = 1
                completionHandler(ProviderItem(item), [], false, nil)
            } catch { completionHandler(nil, fields, false, error) }
        }
        progress.cancellationHandler = { task.cancel() }
        return progress
    }

    func modifyItem(_ item: NSFileProviderItem, baseVersion: NSFileProviderItemVersion, changedFields: NSFileProviderItemFields,
                    contents: URL?, options: NSFileProviderModifyItemOptions, request: NSFileProviderRequest,
                    completionHandler: @escaping (NSFileProviderItem?, NSFileProviderItemFields, Bool, Error?) -> Void) -> Progress {
        let progress = Progress(totalUnitCount: 1)
        let id = item.itemIdentifier.brokerID
        let pathChanges: NSFileProviderItemFields = [.filename, .parentItemIdentifier]
        let changesContents = changedFields.contains(.contents)
        let changesPath = !changedFields.intersection(pathChanges).isEmpty
        let version = versionFields(baseVersion)
        let target = [URLQueryItem(name: "name", value: item.filename),
                      URLQueryItem(name: "parent", value: item.parentItemIdentifier.brokerID)]
        let reply = SystemReply(completionHandler)
        let broker = self.broker
        let task = Task {
            let completionHandler = reply.value
            do {
                let updated: Descriptor
                // Apply the path and content as separately tracked changes. The system retries pending fields.
                if changesContents {
                    guard let contents else { throw CocoaError(.fileReadUnknown) }
                    updated = try await broker.write("/content", method: "PUT", id: id, fields: version, file: contents)
                } else if changesPath {
                    updated = try await broker.write("/item", method: "PATCH", id: id, fields: version + target)
                } else {
                    updated = try await broker.read("/item", id: id)
                }
                progress.completedUnitCount = 1
                completionHandler(ProviderItem(updated), changesContents ? changedFields.intersection(pathChanges) : [], false, nil)
            } catch { completionHandler(nil, changedFields, false, error) }
        }
        progress.cancellationHandler = { task.cancel() }
        return progress
    }

    func deleteItem(identifier: NSFileProviderItemIdentifier, baseVersion: NSFileProviderItemVersion,
                    options: NSFileProviderDeleteItemOptions, request: NSFileProviderRequest,
                    completionHandler: @escaping (Error?) -> Void) -> Progress {
        let progress = Progress(totalUnitCount: 1)
        let fields = versionFields(baseVersion)
        let id = identifier.brokerID
        let reply = SystemReply(completionHandler)
        let broker = self.broker
        let task = Task {
            let completionHandler = reply.value
            do {
                let _: EmptyReply = try await broker.write("/item", method: "DELETE", id: id, fields: fields)
                progress.completedUnitCount = 1
                completionHandler(nil)
            } catch { completionHandler(error) }
        }
        progress.cancellationHandler = { task.cancel() }
        return progress
    }
}
