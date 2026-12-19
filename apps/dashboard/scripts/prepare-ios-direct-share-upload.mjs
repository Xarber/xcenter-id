import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';

const file=new URL(
  '../node_modules/expo-sharing/plugin/template-files/ios/ShareIntoViewController.swift',
  import.meta.url
);

let source=await readFile(file,'utf8');

if(source.includes('XID_DIRECT_SHARE_UPLOAD_V1')){
  console.log('Direct Share Extension already prepared.');
  process.exit(0);
}

assert.ok(
  source.includes('XID_ATOMIC_SHARE_PAYLOAD_V3')
);

assert.ok(
  source.includes('XID_SHARE_HANDOFF_V2')
);

const swift=String.raw`
  // XID_DIRECT_SHARE_UPLOAD_V1

  private var xidClient: XIDShareUploadClient?
  private struct XIDPendingFile {
    let url: URL
    let name: String
    let size: Int64
  }

  private var xidPending: [XIDPendingFile] = []
  private var xidTotal = 0
  private var xidSelectionLabel = ""
  private var xidIndex = 0
  private var xidFile: URL?
  private var xidName = ""
  private var xidSize: Int64 = 0

  private var xidFolders: [XIDShareFolder] = []
  private var xidDestination: String?
  private var xidTransfer: String?

  private var xidBusy = false
  private var xidCompleted = false

  private var xidProgress: UIProgressView?
  private var xidProgressText: UILabel?

  private func xidLabel(
    _ text: String,
    style: UIFont.TextStyle = .body,
    secondary: Bool = false
  ) -> UILabel {
    let label = UILabel()
    label.text = text
    label.font = .preferredFont(forTextStyle: style)
    label.adjustsFontForContentSizeCategory = true
    label.textColor = secondary ? .secondaryLabel : .label
    label.numberOfLines = 0
    return label
  }

  private func xidButton(
    _ title: String,
    primary: Bool = false,
    action: @escaping () -> Void
  ) -> UIButton {
    var config: UIButton.Configuration =
      primary ? .filled() : .tinted()

    config.title = title
    config.cornerStyle = .large

    let button = UIButton(
      configuration: config,
      primaryAction: UIAction { _ in action() }
    )

    button.heightAnchor.constraint(
      greaterThanOrEqualToConstant: 52
    ).isActive = true

    return button
  }

  private func xidRoot() -> UIView {
    let root = UIView()
    root.backgroundColor = .systemBackground
    view = root
    return root
  }

  private func xidBytes(_ bytes: Int64) -> String {
    let formatter = ByteCountFormatter()
    formatter.countStyle = .file
    formatter.includesUnit = true
    formatter.includesCount = true
    formatter.allowsNonnumericFormatting = false

    return formatter.string(fromByteCount: bytes)
  }

  private func xidOwnFile(_ url: URL) -> Bool {
    guard url.isFileURL,
          let groupRoot = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: appGroupId
          ) else { return false }

    let root = groupRoot
      .appendingPathComponent("Library/Caches/expo-sharing")
      .resolvingSymlinksInPath()
      .standardizedFileURL

    let candidate = url.resolvingSymlinksInPath()
      .standardizedFileURL

    let directory = candidate.deletingLastPathComponent()

    guard directory.deletingLastPathComponent().path == root.path,
          UUID(uuidString: directory.lastPathComponent) != nil,
          let info = try? url.resourceValues(
            forKeys: [.isRegularFileKey,.isSymbolicLinkKey]
          ),
          info.isRegularFile == true,
          info.isSymbolicLink != true else {
      return false
    }

    return true
  }

  private func xidRemoveCopy() {
    guard let url = xidFile else { return }
    xidFile = nil
    xidRemoveCopy(at: url)
  }

  private func xidRemoveCopy(at url: URL) {
    guard xidOwnFile(url) else { return }
    try? FileManager.default.removeItem(at: url)

    // Remove only this invocation's now-empty directory.
    let directory = url.deletingLastPathComponent()

    if let entries = try? FileManager.default.contentsOfDirectory(
      atPath: directory.path
    ), entries.isEmpty {
      try? FileManager.default.removeItem(at: directory)
    }

  }

  private func xidDiscardCopies() {
    xidRemoveCopy()
    for entry in xidPending { xidRemoveCopy(at: entry.url) }
    xidPending.removeAll()
  }

  private func xidSelectNextFile() {
    let file = xidPending.removeFirst()
    xidFile = file.url
    xidName = file.name
    xidSize = file.size
    xidIndex += 1
  }

  nonisolated private func xidSupportsFile(_ provider: NSItemProvider) -> Bool {
    if [UTType.fileURL,.image,.movie,.audio,.pdf].contains(where: {
      provider.hasItemConformingToTypeIdentifier($0.identifier)
    }) { return true }
    return provider.hasItemConformingToTypeIdentifier(UTType.data.identifier) &&
      !provider.hasItemConformingToTypeIdentifier(UTType.url.identifier)
  }

  private func xidDirectStart(_ payloads: [SharePayload], expectedCount: Int) {
    let prepared = payloads.compactMap { payload -> XIDPendingFile? in
      guard [.file,.image,.video,.audio].contains(payload.type),
            let url = URL(string: payload.value),
            xidOwnFile(url),
            let info = try? url.resourceValues(forKeys: [.fileSizeKey]),
            let size = info.fileSize, size >= 0,
            size <= 512 * 1024 * 1024 else { return nil }

      let name = payload.metadata?.originalName ?? url.lastPathComponent
      guard !name.isEmpty, name.count <= 160, name != ".", name != "..",
            !name.contains("/"),
            !name.unicodeScalars.contains(where: {
              $0.value == 92 || $0.value < 32
            }) else { return nil }
      return XIDPendingFile(url: url, name: name, size: Int64(size))
    }
    guard expectedCount > 0, expectedCount <= 20,
          payloads.count == expectedCount, prepared.count == expectedCount,
          Set(prepared.map(\.url)).count == expectedCount else {
      for payload in payloads {
        if let url = URL(string: payload.value) { xidRemoveCopy(at: url) }
      }
      xidError("One or more selected files could not be opened. Select up to 20 files, each up to 512 MB.", retry: nil)
      return
    }

    xidTotal = prepared.count
    xidPending = prepared
    xidSelectNextFile()

    guard let root = FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ),
    let credential = XIDShareUploadClient.readCredential(root: root)
    else {
      xidDiscardCopies()
      xidError(
        "Open X-Center ID once while signed in to enable direct sharing.",
        retry: nil
      )
      return
    }

    xidClient = XIDShareUploadClient(
      credential: credential,
      credentialRoot: root
    )

    xidLoadDestinations()
  }

  private func xidLoadDestinations() {
    guard let client = xidClient, !xidBusy else { return }

    xidBusy = true

    xidCentered(
      icon: "folder",
      title: "Loading destinations...",
      detail: nil,
      success: false
    )

    Task { [weak self] in
      guard let self else { return }

      do {
        guard let current = xidFile else {
          throw XIDShareUploadError.fileChanged
        }
        let files = [XIDPendingFile(url: current, name: xidName, size: xidSize)] + xidPending
        let headers = try files.map { file in
          let handle = try FileHandle(forReadingFrom: file.url)
          defer { try? handle.close() }
          let header = try handle.read(upToCount: 8192) ?? Data()
          return ["name": file.name, "header": header.base64EncodedString()]
        }
        let response = try await client.request(
          "destinations", method: "POST", body: ["files": headers]
        )

        let data = try JSONSerialization.data(
          withJSONObject: response
        )

        let decoded = try JSONDecoder().decode(
          XIDShareDestinations.self,
          from: data
        )

        guard decoded.folders.count <= 100,
              Set(decoded.folders.map(\.id)).count ==
                decoded.folders.count else {
          throw XIDShareUploadError.invalidResponse
        }

        self.xidSelectionLabel = decoded.selectionLabel ?? ""
        self.xidFolders = decoded.folders
        self.xidBusy = false
        self.xidRenderPicker()

      } catch {
        self.xidBusy = false

        self.xidError(
          error.localizedDescription,
          retry: { [weak self] in
            self?.xidLoadDestinations()
          }
        )
      }
    }
  }

  private func xidRenderPicker() {
    guard !xidBusy, let client = xidClient else { return }

    let root = xidRoot()
    let safe = root.safeAreaLayoutGuide

    let scroll = UIScrollView()
    scroll.translatesAutoresizingMaskIntoConstraints = false
    scroll.alwaysBounceVertical = true

    let content = UIStackView()
    content.axis = .vertical
    content.spacing = 14
    content.translatesAutoresizingMaskIntoConstraints = false

    scroll.addSubview(content)
    root.addSubview(scroll)

    let title = xidLabel(
      "Save to X-Center ID",
      style: .title1
    )

    title.font = .systemFont(ofSize: 26,weight: .bold)

    content.addArrangedSubview(title)

    content.addArrangedSubview(
      xidLabel(
        "Uploading to @" + client.credential.username,
        style: .subheadline,
        secondary: true
      )
    )

    let fileInfo = UIStackView(arrangedSubviews: [
      xidLabel(xidSelectionLabel.isEmpty ? xidName : xidSelectionLabel,style: .headline),
      xidLabel(
        xidBytes(xidSize + xidPending.reduce(0) { $0 + $1.size }),
        style: .subheadline,
        secondary: true
      )
    ])

    fileInfo.axis = .vertical
    fileInfo.spacing = 5
    fileInfo.isLayoutMarginsRelativeArrangement = true
    fileInfo.layoutMargins = UIEdgeInsets(
      top: 16,left: 16,bottom: 16,right: 16
    )
    fileInfo.backgroundColor = .secondarySystemGroupedBackground
    fileInfo.layer.cornerRadius = 14

    content.addArrangedSubview(fileInfo)

    content.addArrangedSubview(
      xidLabel("Choose a destination",style: .headline)
    )

    let current = xidFolders.first {
      $0.id == xidDestination
    }

    if let current {
      content.addArrangedSubview(
        xidButton("‹  " + current.name) { [weak self] in
          self?.xidDestination = current.parent
          self?.xidRenderPicker()
        }
      )
    } else {
      content.addArrangedSubview(
        xidLabel("Your files",style: .headline)
      )
    }

    let children = xidFolders.filter {
      $0.parent == xidDestination
    }.sorted {
      $0.name.localizedStandardCompare($1.name) == .orderedAscending
    }

    for folder in children {
      var config = UIButton.Configuration.plain()
      config.title = folder.name
      config.subtitle = folder.kind?.capitalized
      config.image = UIImage(systemName: folder.symbol)
      config.imagePadding = 12
      config.titleAlignment = .leading
      config.contentInsets = NSDirectionalEdgeInsets(
        top: 14,leading: 12,bottom: 14,trailing: 12
      )

      let row = UIButton(
        configuration: config,
        primaryAction: UIAction { [weak self] _ in
          self?.xidDestination = folder.id
          self?.xidRenderPicker()
        }
      )

      row.contentHorizontalAlignment =
        .left

      let chevron = UIImageView(
        image: UIImage(systemName: "chevron.right")
      )

      chevron.tintColor = .tertiaryLabel
      chevron.contentMode = .scaleAspectFit
      chevron.translatesAutoresizingMaskIntoConstraints = false

      row.addSubview(chevron)

      NSLayoutConstraint.activate([
        chevron.trailingAnchor.constraint(
          equalTo: row.trailingAnchor,
          constant: -14
        ),
        chevron.centerYAnchor.constraint(
          equalTo: row.centerYAnchor
        ),
        chevron.widthAnchor.constraint(equalToConstant: 12),
        chevron.heightAnchor.constraint(equalToConstant: 18)
      ])

      row.heightAnchor.constraint(
        greaterThanOrEqualToConstant: 58
      ).isActive = true

      row.backgroundColor = .secondarySystemGroupedBackground
      row.layer.cornerRadius = 12

      content.addArrangedSubview(row)
    }

    if children.isEmpty {
      content.addArrangedSubview(
        xidLabel(
          "No folders here. You can upload directly to this location.",
          style: .subheadline,
          secondary: true
        )
      )
    }

    let upload = xidButton(
      "Upload here",
      primary: true
    ) { [weak self] in
      self?.xidBeginUpload()
    }

    let cancel = xidButton("") { [weak self] in
      guard let self, !self.xidBusy else { return }

      self.xidDiscardCopies()
      self.close()
    }

    var cancelConfig = cancel.configuration
    cancelConfig?.image = UIImage(systemName: "xmark")
    cancel.configuration = cancelConfig
    cancel.accessibilityLabel = "Cancel sharing"

    cancel.widthAnchor.constraint(
      equalToConstant: 52
    ).isActive = true

    cancel.setContentHuggingPriority(
      .required,
      for: .horizontal
    )

    let buttons = UIStackView(
      arrangedSubviews: [upload,cancel]
    )

    buttons.axis = .horizontal
    buttons.spacing = 10
    buttons.alignment = .fill
    buttons.translatesAutoresizingMaskIntoConstraints = false

    let footer = UIView()
    footer.backgroundColor = .systemBackground
    footer.translatesAutoresizingMaskIntoConstraints = false
    footer.addSubview(buttons)

    let separator = UIView()
    separator.backgroundColor = .separator
    separator.translatesAutoresizingMaskIntoConstraints = false

    footer.addSubview(separator)
    root.addSubview(footer)

    NSLayoutConstraint.activate([
      scroll.topAnchor.constraint(equalTo: safe.topAnchor),
      scroll.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
      scroll.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
      scroll.bottomAnchor.constraint(equalTo: footer.topAnchor),

      content.topAnchor.constraint(
        equalTo: scroll.contentLayoutGuide.topAnchor,
        constant: 20
      ),
      content.bottomAnchor.constraint(
        equalTo: scroll.contentLayoutGuide.bottomAnchor,
        constant: -20
      ),
      content.leadingAnchor.constraint(
        equalTo: scroll.contentLayoutGuide.leadingAnchor,
        constant: 18
      ),
      content.trailingAnchor.constraint(
        equalTo: scroll.contentLayoutGuide.trailingAnchor,
        constant: -18
      ),
      content.widthAnchor.constraint(
        equalTo: scroll.frameLayoutGuide.widthAnchor,
        constant: -36
      ),

      footer.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
      footer.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
      footer.bottomAnchor.constraint(equalTo: safe.bottomAnchor),

      separator.topAnchor.constraint(equalTo: footer.topAnchor),
      separator.leadingAnchor.constraint(equalTo: footer.leadingAnchor),
      separator.trailingAnchor.constraint(equalTo: footer.trailingAnchor),
      separator.heightAnchor.constraint(
        equalToConstant: 1 / UIScreen.main.scale
      ),

      buttons.topAnchor.constraint(
        equalTo: footer.topAnchor,
        constant: 12
      ),
      buttons.bottomAnchor.constraint(
        equalTo: footer.bottomAnchor,
        constant: -12
      ),
      buttons.leadingAnchor.constraint(
        equalTo: footer.leadingAnchor,
        constant: 16
      ),
      buttons.trailingAnchor.constraint(
        equalTo: footer.trailingAnchor,
        constant: -16
      )
    ])
  }

  private func xidCentered(
    icon: String,
    title: String,
    detail: String?,
    success: Bool,
    progress: Bool = false,
    actions: [UIView] = []
  ) {
    let root = xidRoot()

    xidProgress = nil
    xidProgressText = nil

    let symbol = UIImageView(
      image: UIImage(systemName: icon)
    )

    symbol.tintColor = success ? .systemGreen : .systemBlue
    symbol.contentMode = .scaleAspectFit

    symbol.widthAnchor.constraint(
      equalToConstant: 76
    ).isActive = true

    symbol.heightAnchor.constraint(
      equalToConstant: 76
    ).isActive = true

    let heading = xidLabel(title,style: .title2)
    heading.font = .systemFont(ofSize: 23,weight: .bold)
    heading.textAlignment = .center

    let stack = UIStackView(
      arrangedSubviews: [symbol,heading]
    )

    stack.axis = .vertical
    stack.spacing = 16
    stack.alignment = .center
    stack.translatesAutoresizingMaskIntoConstraints = false

    if let detail {
      let description = xidLabel(
        detail,
        style: .subheadline,
        secondary: true
      )

      description.textAlignment = .center
      description.lineBreakMode = .byTruncatingMiddle
      description.numberOfLines = 3

      stack.addArrangedSubview(description)

      description.widthAnchor.constraint(
        lessThanOrEqualTo: stack.widthAnchor
      ).isActive = true
    }

    if progress {
      let bar = UIProgressView(progressViewStyle: .default)

      bar.progressTintColor = .systemBlue
      bar.trackTintColor = .tertiarySystemFill
      bar.clipsToBounds = true
      bar.layer.cornerRadius = 4

      stack.addArrangedSubview(bar)

      NSLayoutConstraint.activate([
        bar.widthAnchor.constraint(
          equalTo: stack.widthAnchor
        ),
        bar.heightAnchor.constraint(
          equalToConstant: 8
        )
      ])

      let label = xidLabel(
        "\(xidBytes(0)) / \(xidBytes(xidSize)) (0%)",
        style: .subheadline,
        secondary: true
      )

      label.textAlignment = .center
      label.font = .monospacedDigitSystemFont(
        ofSize: 13,
        weight: .regular
      )

      stack.addArrangedSubview(label)

      xidProgress = bar
      xidProgressText = label

      if !UIAccessibility.isReduceMotionEnabled {
        let animation = CABasicAnimation(
          keyPath: "opacity"
        )

        animation.fromValue = 1
        animation.toValue = 0.45
        animation.duration = 0.85
        animation.autoreverses = true
        animation.repeatCount = .infinity

        symbol.layer.add(
          animation,
          forKey: "xid-upload-pulse"
        )
      }
    }

    for action in actions {
      stack.addArrangedSubview(action)

      action.widthAnchor.constraint(
        equalTo: stack.widthAnchor
      ).isActive = true
    }

    root.addSubview(stack)

    let safe = root.safeAreaLayoutGuide

    NSLayoutConstraint.activate([
      stack.centerXAnchor.constraint(
        equalTo: safe.centerXAnchor
      ),
      stack.centerYAnchor.constraint(
        equalTo: safe.centerYAnchor
      ),
      stack.widthAnchor.constraint(
        lessThanOrEqualToConstant: 340
      ),
      stack.widthAnchor.constraint(
        lessThanOrEqualTo: safe.widthAnchor,
        constant: -48
      )
    ])

    let preferredWidth = stack.widthAnchor.constraint(
      equalTo: safe.widthAnchor,
      constant: -48
    )

    preferredWidth.priority = .defaultHigh
    preferredWidth.isActive = true

    if success && !UIAccessibility.isReduceMotionEnabled {
      symbol.alpha = 0

      symbol.transform = CGAffineTransform(
        scaleX: 0.8,
        y: 0.8
      )

      UIView.animate(
        withDuration: 0.25
      ) {
        symbol.alpha = 1
        symbol.transform = .identity
      }
    }

    UIAccessibility.post(
      notification: .screenChanged,
      argument: heading
    )
  }

  private func xidUpdateProgress(
    _ acknowledged: Int64
  ) {
    let fraction: Float

    if xidSize == 0 {
      fraction = 1
    } else {
      fraction = Float(
        Double(acknowledged) / Double(xidSize)
      )
    }

    let percent = Int(
      (Double(fraction) * 100).rounded(.down)
    )

    xidProgress?.setProgress(
      fraction,
      animated: true
    )

    xidProgressText?.text =
      "\(xidBytes(acknowledged)) / " +
      "\(xidBytes(xidSize)) (\(percent)%)"

    xidProgress?.accessibilityValue =
      "\(percent) percent"
  }

  private func xidError(
    _ message: String,
    retry: (() -> Void)?
  ) {
    xidBusy = false

    var actions: [UIView] = []

    if let retry {
      actions.append(
        xidButton(
          "Retry",
          primary: true,
          action: retry
        )
      )
    }

    actions.append(
      xidButton("Close") { [weak self] in
        guard let self, !self.xidBusy else { return }

        self.xidBusy = true

        let transfer = self.xidTransfer
        let client = self.xidClient

        self.xidCentered(
          icon: "xmark.circle",
          title: "Closing...",
          detail: nil,
          success: false
        )

        Task { [weak self] in
          // Cancel only the exact transfer owned by
          // this extension. The server refuses cancellation
          // of an already committed file.

          if let transfer, let client {
            _ = try? await client.request(
              "uploads/" + transfer,
              method: "DELETE"
            )
          }

          guard let self else { return }

          self.xidDiscardCopies()
          self.close()
        }
      }
    )

    xidCentered(
      icon: "exclamationmark.circle",
      title: "Unable to upload",
      detail: message,
      success: false,
      actions: actions
    )
  }

  private func xidBeginUpload() {
    guard !xidBusy,
          !xidCompleted,
          let client = xidClient,
          let file = xidFile,
          xidOwnFile(file) else {
      return
    }

    xidBusy = true

    let destination = xidDestination
    let size = xidSize
    let name = xidName

    // The destination picker is replaced in its entirety.
    // No Cancel button or filename card remains.

    xidCentered(
      icon: "icloud.and.arrow.up",
      title: xidTotal == 1 ? "Uploading file..." : "Uploading file \(xidIndex) of \(xidTotal)…",
      detail: name,
      success: false,
      progress: true
    )

    Task { [weak self] in
      guard let self else { return }

      do {
        let info = try file.resourceValues(
          forKeys: [.fileSizeKey,.isRegularFileKey,.isSymbolicLinkKey]
        )

        guard info.isRegularFile == true,
              info.isSymbolicLink != true,
              let actualSize = info.fileSize,
              Int64(actualSize) == size else {
          throw XIDShareUploadError.fileChanged
        }

        // If a known transfer exists, resume that exact
        // transfer rather than creating duplicate files.

        let transfer: String
        let chunkSize: Int
        var position: Int64

        if let existing = self.xidTransfer {
          let current = try await client.request(
            "uploads/" + existing,
            method: "GET"
          )

          if current["committed"] as? Bool == true {
            guard current["id"] as? String == existing,
                  current["size"] as? Int64 == size,
                  current["received"] as? Int64 == size else {
              throw XIDShareUploadError.commitUnconfirmed
            }

            self.xidFinishSuccess()
            return
          }

          guard current["id"] as? String == existing,
                let remoteSize = current["size"] as? Int64,
                remoteSize == size,
                let received = current["received"] as? Int64,
                received >= 0,
                received <= size,
                let chunk = current["chunkSize"] as? Int,
                chunk > 0,
                chunk <= 1024 * 1024 else {
            throw XIDShareUploadError.invalidResponse
          }

          transfer = existing
          chunkSize = chunk
          position = received

        } else {
          let folderValue: Any

          if let destination {
            folderValue = destination
          } else {
            folderValue = NSNull()
          }

          let started = try await client.request(
            "uploads",
            method: "POST",
            body: [
              "name": name,
              "size": size,
              "folder": folderValue
            ]
          )

          guard let id = started["id"] as? String,
                UUID(uuidString: id) != nil,
                let chunk = started["chunkSize"] as? Int,
                chunk > 0,
                chunk <= 1024 * 1024 else {
            throw XIDShareUploadError.invalidResponse
          }

          self.xidTransfer = id

          transfer = id
          chunkSize = chunk
          position = 0
        }

        self.xidUpdateProgress(position)

        let handle = try FileHandle(
          forReadingFrom: file
        )

        defer {
          try? handle.close()
        }

        try handle.seek(
          toOffset: UInt64(position)
        )

        while position < size {
          try Task.checkCancellation()

          let length = Int(
            min(Int64(chunkSize),size-position)
          )

          guard let bytes = try handle.read(
            upToCount: length
          ),
          bytes.count == length else {
            throw XIDShareUploadError.fileChanged
          }

          let expected = position + Int64(length)

          let accepted = try await client.request(
            "uploads/" + transfer,
            method: "PUT",
            body: [
              "position": position,
              "content": bytes.base64EncodedString()
            ],
            retryChunk: true
          )

          guard accepted["received"] as? Int64 == expected else {
            throw XIDShareUploadError.invalidResponse
          }

          position = expected

          self.xidUpdateProgress(position)
        }

        // Success is determined by the commit response,
        // never by progress reaching one hundred percent.

        let committed: [String: Any]

        do {
          committed = try await client.request(
            "uploads/" + transfer,
            method: "POST",
            body: [:]
          )
        } catch {
          // A lost response does not imply failed commit.
          // Query this exact upload before reporting success
          // or offering another attempt.

          let confirmed = try await client.request(
            "uploads/" + transfer,
            method: "GET"
          )

          guard confirmed["id"] as? String == transfer,
                confirmed["committed"] as? Bool == true,
                confirmed["size"] as? Int64 == size,
                confirmed["received"] as? Int64 == size else {
            throw XIDShareUploadError.commitUnconfirmed
          }

          committed = confirmed
        }

        guard committed["id"] as? String == transfer else {
          throw XIDShareUploadError.commitUnconfirmed
        }

        self.xidFinishSuccess()

      } catch {
        // Retain known transfer identity for Retry.
        // Never start a second file after an uncertain
        // final commit.

        self.xidError(
          self.xidIndex > 1 ?
            "\(self.xidIndex - 1) of \(self.xidTotal) files uploaded. " + error.localizedDescription :
            error.localizedDescription,
          retry: { [weak self] in
            self?.xidBeginUpload()
          }
        )
      }
    }
  }

  private func xidFinishSuccess() {
    guard !xidCompleted else { return }

    xidBusy = false
    xidTransfer = nil
    xidRemoveCopy()
    if !xidPending.isEmpty {
      xidSelectNextFile()
      xidBeginUpload()
      return
    }
    xidCompleted = true

    // Completely replace uploading state:
    // no filename, progress bar or size information.

    xidCentered(
      icon: "checkmark.circle.fill",
      title: "Upload complete",
      detail: nil,
      success: true
    )

    UINotificationFeedbackGenerator()
      .notificationOccurred(.success)

    Task { [weak self] in
      try? await Task.sleep(
        nanoseconds: 1_500_000_000
      )

      guard let self, self.xidCompleted else {
        return
      }

      self.close()
    }
  }

`;

const helper=String.raw`

private struct XIDShareUploadCredential: Codable {
  let credential: String
  let expires: Double
  let username: String
}

private struct XIDShareFolder: Decodable {
  let id: String
  let name: String
  let parent: String?
  let kind: String?

  var symbol: String {
    switch kind {
    case "library": return "books.vertical"
    case "photos": return "photo.on.rectangle"
    case "music": return "music.note.list"
    case "recordings": return "waveform"
    case "notes": return "note.text"
    case "pdfs": return "book"
    case "code": return "chevron.left.forwardslash.chevron.right"
    case "zip": return "archivebox"
    case "apps": return "app.badge"
    case "models": return "cube"
    case "vector": return "point.topleft.down.to.point.bottomright.curvepath"
    case "spreadsheets": return "tablecells"
    case "presentations": return "rectangle.on.rectangle"
    default: return "folder"
    }
  }
}

private struct XIDShareDestinations: Decodable {
  let folders: [XIDShareFolder]
  let selectionLabel: String?
}

private enum XIDShareUploadError: LocalizedError {
  case invalidResponse
  case authorizationExpired
  case fileChanged
  case commitUnconfirmed
  case server(String)
  case unavailable

  var errorDescription: String? {
    switch self {
    case .invalidResponse:
      return "The server returned an invalid upload acknowledgement."
    case .authorizationExpired:
      return "Open X-Center ID while signed in to renew sharing access."
    case .fileChanged:
      return "The prepared file changed or could not be read."
    case .commitUnconfirmed:
      return "The server has not confirmed that this file was saved. Retry to check the existing upload."
    case .server(let message):
      return message
    case .unavailable:
      return "The upload service is temporarily unavailable."
    }
  }
}

private final class XIDShareNoRedirect:
  NSObject, URLSessionTaskDelegate {

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    // Never forward the upload credential to any
    // redirected destination.
    completionHandler(nil)
  }
}

private final class XIDShareUploadClient {
  let credential: XIDShareUploadCredential

  private let session: URLSession

  private let delegate = XIDShareNoRedirect()

  private let root =
    "https://id.xcenter.it/account/files/share-extension/"

  private let credentialRoot: URL

  init(
    credential: XIDShareUploadCredential,
    credentialRoot: URL
  ) {
    self.credential = credential
    self.credentialRoot = credentialRoot

    let config = URLSessionConfiguration.ephemeral

    config.httpShouldSetCookies = false
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    config.urlCache = nil
    config.requestCachePolicy = .reloadIgnoringLocalCacheData

    config.timeoutIntervalForRequest = 30
    config.timeoutIntervalForResource = 60

    self.session = URLSession(
      configuration: config,
      delegate: delegate,
      delegateQueue: nil
    )
  }

  deinit {
    session.invalidateAndCancel()
  }

  static func readCredential(
    root: URL
  ) -> XIDShareUploadCredential? {
    let path = root.appendingPathComponent(
      "XIDShareUploadCredential.json",
      isDirectory: false
    )

    guard let properties = try? path.resourceValues(
      forKeys: [
        .isRegularFileKey,
        .isSymbolicLinkKey,
        .fileSizeKey
      ]
    ),
    properties.isRegularFile == true,
    properties.isSymbolicLink != true,
    let size = properties.fileSize,
    size > 0,
    size <= 4096,
    let data = try? Data(contentsOf: path),
    data.count == size,
    let value = try? JSONDecoder().decode(
      XIDShareUploadCredential.self,
      from: data
    ),
    value.credential.range(
      of: "^[A-Za-z0-9_-]{43}$",
      options: .regularExpression
    ) != nil,
    !value.username.isEmpty,
    value.username.count <= 80,
    value.expires.isFinite,
    value.expires > Date().timeIntervalSince1970 * 1000 else {
      return nil
    }

    return value
  }

  private func retryDelay(
    _ response: HTTPURLResponse,
    attempt: Int
  ) -> UInt64? {
    let fallback = 0.5 * pow(2,Double(attempt))

    guard let raw = response.value(
      forHTTPHeaderField: "Retry-After"
    ) else {
      return UInt64(fallback * 1_000_000_000)
    }

    let requested: Double

    if let seconds = Double(raw),
       seconds.isFinite,
       seconds >= 0 {
      requested = seconds
    } else {
      let formatter = DateFormatter()

      formatter.locale = Locale(
        identifier: "en_US_POSIX"
      )

      formatter.timeZone = TimeZone(
        secondsFromGMT: 0
      )

      formatter.dateFormat =
        "EEE, dd MMM yyyy HH:mm:ss zzz"

      guard let date = formatter.date(from: raw) else {
        return nil
      }

      requested = max(
        0,
        date.timeIntervalSinceNow
      )
    }

    guard requested <= 8 else {
      return nil
    }

    return UInt64(
      max(requested,fallback) * 1_000_000_000
    )
  }

  func request(
    _ path: String,
    method: String,
    body: [String: Any]? = nil,
    retryChunk: Bool = false
  ) async throws -> [String: Any] {

    let uploadPath =
      path == "uploads" ||
      path.range(
        of: "^uploads/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
        options: .regularExpression
      ) != nil

    let valid =
      (path == "destinations" && method == "POST") ||
      (path == "uploads" && method == "POST") ||
      (uploadPath && path != "uploads" &&
        ["GET","POST","PUT","DELETE"].contains(method))

    guard valid,
          let url = URL(string: root + path) else {
      throw XIDShareUploadError.invalidResponse
    }

    var request = URLRequest(url: url)

    request.httpMethod = method
    request.timeoutInterval = method == "DELETE" ? 5 : 30

    request.setValue(
      credential.credential,
      forHTTPHeaderField: "X-XID-Share-Upload"
    )

    request.setValue(
      "application/json",
      forHTTPHeaderField: "Accept"
    )

    if let body {
      request.setValue(
        "application/json",
        forHTTPHeaderField: "Content-Type"
      )

      request.httpBody = try JSONSerialization.data(
        withJSONObject: body, options: [.withoutEscapingSlashes]
      )
    }

    let replayableChunk =
      retryChunk && method == "PUT" &&
      uploadPath && path != "uploads"

    // Reuse the serialized request for every retry.
    // Only identical chunks may recover from an
    // ambiguous network failure.

    for attempt in 0..<4 {
      try Task.checkCancellation()

      // Re-read shared authorization before every request.
      // Account switching or logout must invalidate an
      // already open extension, not just future invocations.

      guard let active = Self.readCredential(
        root: credentialRoot
      ),
      active.credential == credential.credential,
      active.username == credential.username,
      credential.expires >
        Date().timeIntervalSince1970 * 1000 else {
        throw XIDShareUploadError.authorizationExpired
      }

      let result: (Data, URLResponse)

      do {
        result = try await session.data(for: request)
      } catch {
        guard replayableChunk,
              attempt < 3,
              let failure = error as? URLError,
              [
                .timedOut,
                .networkConnectionLost,
                .notConnectedToInternet,
                .cannotConnectToHost
              ].contains(failure.code) else {
          throw XIDShareUploadError.unavailable
        }

        try await Task.sleep(
          nanoseconds:
            UInt64(500_000_000) << attempt
        )

        continue
      }

      let (data,rawResponse) = result

      guard let response = rawResponse as? HTTPURLResponse,
            response.url == url,
            data.count <= 256 * 1024 else {
        throw XIDShareUploadError.invalidResponse
      }

      if response.statusCode == 401 ||
         response.statusCode == 403 {
        throw XIDShareUploadError.authorizationExpired
      }

      let throttled =
        response.statusCode == 429 && method != "DELETE"

      let transientChunk =
        replayableChunk &&
        [502,503,504].contains(response.statusCode)

      if (throttled || transientChunk),
         attempt < 3,
         let delay = retryDelay(response,attempt: attempt) {
        try await Task.sleep(nanoseconds: delay)
        continue
      }

      let decoded = try? JSONSerialization.jsonObject(
        with: data
      ) as? [String: Any]

      guard (200...299).contains(response.statusCode) else {
        let message = decoded?["error"] as? String ??
          "Upload request failed (\(response.statusCode))."

        throw XIDShareUploadError.server(
          String(message.prefix(240))
        )
      }

      guard let decoded else {
        throw XIDShareUploadError.invalidResponse
      }

      return decoded
    }

    throw XIDShareUploadError.unavailable
  }
}

`;

// Preserve the proven Photos and Files preparation
// mechanisms. Replace only the post-copy handoff.

const copyMarker=
  '      NSLog("[XIDShare] extension: copy-prepared")';

const start=source.indexOf(copyMarker);

assert.ok(start>=0);

const end=source.indexOf(
  '      openParentApp()',
  start
);

assert.ok(end>start);

const previous=source.slice(start,end);

assert.ok(
  previous.includes('saveToUserDefaults(payload)')
);

source=
  source.slice(0,start)+
  '      xidDirectStart(payload, expectedCount: providerCount)\n'+
  source.slice(end+'      openParentApp()'.length);

const loadAnchor = '    NSLog("[XIDShare] extension: storage-accessible")';
assert.equal(source.split(loadAnchor).length, 2);
source = source.replace(loadAnchor, `    let providerCount = items.flatMap { $0.attachments ?? [] }
      .filter { xidSupportsFile($0) }.count
    guard (1...20).contains(providerCount) else {
      showShareFailure("Select between 1 and 20 supported files.")
      return
    }
` + loadAnchor);

// When a durable copy cannot be prepared, retain a
// visible failure rather than attempting an unreliable
// automatic foreground launch.

const bookmarkStart=source.indexOf(
  '        if await xidPrepareBookmark(items) {',
  source.indexOf('private func handleShare()')
);

if(bookmarkStart>=0){
  const next=source.indexOf(
    '        NSLog("[XIDShare] extension: bookmark-unavailable")',
    bookmarkStart
  );

  assert.ok(next>bookmarkStart);

  source=
    source.slice(0,bookmarkStart)+
    source.slice(next);
}

const emptyPayload = source.indexOf('      guard !payload.isEmpty else {', source.indexOf('private func handleShare()'));
const submitPayload = source.indexOf('      xidDirectStart(payload, expectedCount: providerCount)', emptyPayload);
assert.ok(emptyPayload >= 0 && submitPayload > emptyPayload);
source = source.slice(0, emptyPayload) + source.slice(submitPayload);

const providerLoop = '      for provider in attachments {';
assert.equal(source.split(providerLoop).length, 2);
source = source.replace(providerLoop, '      for provider in attachments where xidSupportsFile(provider) {');

// Replace ordinary preparation failure alerts with
// the same custom extension-local error presentation.

const failureStart=source.indexOf(
  '  private func showShareFailure(_ message: String) {'
);

const failureEnd=source.indexOf(
  '\n  private func',
  failureStart+1
);

assert.ok(failureStart>=0&&failureEnd>failureStart);

source=
  source.slice(0,failureStart)+
  `  private func showShareFailure(_ message: String) {
    xidError(message,retry:nil)
  }
`+
  source.slice(failureEnd);

const anchor='  private func handleShare() {';

assert.equal(
  source.split(anchor).length,
  2
);

source=source.replace(
  anchor,
  swift+'\n'+anchor
);

source+='\n'+helper+'\n';

assert.ok(
  source.includes('xidDirectStart(payload, expectedCount: providerCount)')
);

assert.ok(
  source.includes('XID_DIRECT_SHARE_UPLOAD_V1')
);

await writeFile(file,source);

console.log(
  'Prepared direct iOS Share Extension uploads.'
);

console.log(
  'Fixed bottom picker, acknowledged progress and custom completion implemented.'
);
