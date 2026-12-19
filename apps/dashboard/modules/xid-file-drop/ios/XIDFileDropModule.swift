#if canImport(FoundationModels)
import FoundationModels
#endif
import UserNotifications
import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

public class XIDFileDropModule: Module {
  public func definition() -> ModuleDefinition {
    Name("XIDFileDrop")

    AsyncFunction("releaseHeadline") { (notes: String) async throws -> String in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *), case .available = SystemLanguageModel.default.availability {
        let session = LanguageModelSession(instructions: "Summarize only these release notes in one short line. Prioritize the most important features across all versions. No bullets.")
        var input = notes
        if input.count > 4800 {
          let lines = notes.split(separator: "\n")
          input = lines.map { String($0.prefix(max(1, 4600 / max(1, lines.count)))) }.joined(separator: "\n")
        }
        let response = try await session.respond(to: input)
        return response.content
      }
      #endif
      return ""
    }

    AsyncFunction("scheduleItemAlerts") { (endpoint: String, ticket: String) in
      try XIDItemRefresh.enable(endpoint: endpoint, ticket: ticket)
    }

    AsyncFunction("enableItemAlerts") { (promise: Promise) in
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
        promise.resolve(granted)
      }
    }

    AsyncFunction("postItemAlert") { (body: String, promise: Promise) in
      let content = UNMutableNotificationContent()
      content.title = "X-Center ID"
      content.body = body
      content.sound = .default
      let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
      UNUserNotificationCenter.current().add(request) { error in promise.resolve(error == nil) }
    }

    Function("getBuildIdentity") {
      let info = Bundle.main.infoDictionary ?? [:]

      let revision = info["XIDBinaryRevision"] as? String ?? ""

      return [
        "revision": revision,
        "version": info["CFBundleShortVersionString"] as? String ?? "",
        "build": info["CFBundleVersion"] as? String ?? ""
      ]
    }

    AsyncFunction("offlineDirectory") { (owner: String) throws -> String in
      try offlineDirectory(owner).absoluteString
    }

    AsyncFunction("commitOfflineFile") { (owner: String, temporary: String, destination: String) in
      let directory = try offlineDirectory(owner)
      guard temporary.range(of: #"^pending-[a-f0-9-]{36}$"#, options: .regularExpression) != nil,
            destination.range(of: #"^[a-f0-9-]{36}(-[a-f0-9]{64}\.(mp3|m4a|aac|ogg|flac|aiff|jpg|bin)|\.json)$"#, options: .regularExpression) != nil else {
        throw CocoaError(.fileWriteInvalidFileName)
      }
      let source = directory.appendingPathComponent(temporary)
      let target = directory.appendingPathComponent(destination)
      let manager = FileManager.default
      let sourceValues = try source.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
      guard sourceValues.isRegularFile == true, sourceValues.isSymbolicLink != true else {
        throw CocoaError(.fileReadUnsupportedScheme)
      }
      if manager.fileExists(atPath: target.path) {
        let targetValues = try target.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        guard targetValues.isRegularFile == true, targetValues.isSymbolicLink != true else {
          throw CocoaError(.fileWriteInvalidFileName)
        }
        _ = try manager.replaceItemAt(target, withItemAt: source)
      } else {
        try manager.moveItem(at: source, to: target)
      }
      try manager.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: target.path)
    }

    View(XIDFileDropView.self) {
      Events("onFile", "onFailure", "onDrag")
      Prop("maxBytes") { (view, value: Double) in view.maxBytes = max(0, value) }
    }
  }
}

private func offlineDirectory(_ owner: String) throws -> URL {
  guard UUID(uuidString: owner) != nil else { throw CocoaError(.fileWriteInvalidFileName) }
  let manager = FileManager.default
  let base = try manager.url(for: .applicationSupportDirectory, in: .userDomainMask,
                             appropriateFor: nil, create: true)
  var root = base.appendingPathComponent("XCenterOfflineMusic", isDirectory: true)
  try manager.createDirectory(at: root, withIntermediateDirectories: true)
  guard try root.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink != true else {
    throw CocoaError(.fileWriteInvalidFileName)
  }
  var options = URLResourceValues()
  options.isExcludedFromBackup = true
  try root.setResourceValues(options)
  let directory = root.appendingPathComponent(owner.lowercased(), isDirectory: true)
  try manager.createDirectory(at: directory, withIntermediateDirectories: true)
  guard try directory.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink != true else {
    throw CocoaError(.fileWriteInvalidFileName)
  }
  try manager.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
                            ofItemAtPath: directory.path)
  return directory
}

final class XIDFileDropView: ExpoView, UIDropInteractionDelegate {
  let onFile = EventDispatcher()
  let onFailure = EventDispatcher()
  let onDrag = EventDispatcher()
  var maxBytes: Double = 0
  private var copying = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    addInteraction(UIDropInteraction(delegate: self))
  }

  func dropInteraction(_ interaction: UIDropInteraction, canHandle session: UIDropSession) -> Bool {
    !copying && maxBytes > 0 && session.items.contains { item in
      item.itemProvider.hasItemConformingToTypeIdentifier(UTType.data.identifier) || item.itemProvider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier)
    }
  }

  func dropInteraction(_ interaction: UIDropInteraction, sessionDidEnter session: UIDropSession) { onDrag(["active": true]) }
  func dropInteraction(_ interaction: UIDropInteraction, sessionDidExit session: UIDropSession) { onDrag(["active": false]) }
  func dropInteraction(_ interaction: UIDropInteraction, sessionDidEnd session: UIDropSession) { onDrag(["active": false]) }
  func dropInteraction(_ interaction: UIDropInteraction, sessionDidUpdate session: UIDropSession) -> UIDropProposal {
    UIDropProposal(operation: .copy)
  }

  func dropInteraction(_ interaction: UIDropInteraction, performDrop session: UIDropSession) {
    guard !copying else { return }
    copying = true
    copyNext(Array(session.items.prefix(100).map(\.itemProvider)), index: 0, remaining: maxBytes)
  }

  private func copyNext(_ providers: [NSItemProvider], index: Int, remaining: Double) {
    guard index < providers.count, window != nil else { copying = false; return }
    let provider = providers[index]
    guard let type = provider.registeredTypeIdentifiers.first(where: { identifier in
      UTType(identifier)?.conforms(to: .data) == true && UTType(identifier)?.conforms(to: .url) != true
    }) ?? (provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) ? UTType.fileURL.identifier : nil) else {
      onFailure(["message": "This item was not offered as a file."])
      copyNext(providers, index: index + 1, remaining: remaining)
      return
    }
    let name = provider.suggestedName
    let copy: (URL?) -> Void = { [weak self] url in
      var target: URL?
      var result: [String: Any]?
      var used: Double = 0
      var failure = "Could not read the dropped file."
      do {
        guard let url, url.isFileURL else { throw CocoaError(.fileReadUnknown) }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey, .isSymbolicLinkKey])
        let cache = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let capacity = try cache.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]).volumeAvailableCapacityForImportantUsage
        guard values.isRegularFile == true, values.isSymbolicLink != true, let size = values.fileSize, Double(size) <= remaining,
              capacity.map({ Int64(size) <= $0 - 32 * 1024 * 1024 }) ?? true else {
          failure = "The dropped file exceeds available storage or is not a file."
          throw CocoaError(.fileWriteOutOfSpace)
        }
        let destination = cache.appendingPathComponent("xid-drop-" + UUID().uuidString)
        target = destination
        try FileManager.default.copyItem(at: url, to: destination)
        let providedName = name ?? url.lastPathComponent
        let ext = UTType(type)?.preferredFilenameExtension ?? url.pathExtension
        let filename = (providedName as NSString).pathExtension.isEmpty && !ext.isEmpty ? providedName + "." + ext : providedName
        result = ["uri": destination.absoluteString, "name": filename]
        used = Double(size)
      } catch {
        if let target { try? FileManager.default.removeItem(at: target) }
        target = nil
      }
      DispatchQueue.main.async {
        guard let self, self.window != nil else {
          if let target { try? FileManager.default.removeItem(at: target) }
          return
        }
        if let result { self.onFile(result) } else { self.onFailure(["message": failure]) }
        self.copyNext(providers, index: index + 1, remaining: remaining - used)
      }
    }
    if type == UTType.fileURL.identifier {
      provider.loadItem(forTypeIdentifier: type, options: nil) { item, _ in
        if let url = item as? URL { copy(url) }
        else if let data = item as? Data { copy(URL(dataRepresentation: data, relativeTo: nil)) }
        else { copy(nil) }
      }
    } else {
      provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in copy(url) }
    }
  }
}
