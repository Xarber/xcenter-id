import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';

const file=new URL(
  '../node_modules/expo-sharing/plugin/template-files/ios/ShareIntoViewController.swift',
  import.meta.url
);

let source=await readFile(file,'utf8');

const marker='XID_AUTOMATIC_SHARE_PRESENTATION_V1';

if(source.includes(marker)){
  console.log('Automatic share presentation already prepared.');
  process.exit(0);
}

assert.ok(
  source.includes(
    '// XID: prefer Photos file representations'
  ),
  'Run the existing sharing preparation first.'
);

function replace(oldValue,newValue,label){
  const count=source.split(oldValue).length-1;

  assert.equal(count,1,label);

  source=source.replace(oldValue,newValue);
}

replace(
  'class ShareIntoViewController: SLComposeServiceViewController {',
  `class ShareIntoViewController: UIViewController {
  // XID_AUTOMATIC_SHARE_PRESENTATION_V1

  private var shareStarted = false`,
  'Replace the default Apple share composer'
);

replace(
  'import Social\n',
  '',
  'Remove the unused composer framework'
);

// Replace the composer-specific lifecycle and core
// processing function. Keep provider parsing, storage
// validation and file copying from the previous patch.

const start=source.indexOf(
  '  // MARK: - Lifecycle'
);

const end=source.indexOf(
  '  nonisolated private func processInputItems(',
  start
);

assert.ok(start>=0&&end>start);

const previous=source.slice(start,end);

assert.ok(previous.includes('didSelectPost()'));
assert.ok(previous.includes('viewWillAppear'));
assert.ok(previous.includes('saveToUserDefaults(payload)'));
assert.ok(previous.includes('openParentApp()'));

source=source.slice(0,start)+String.raw`
  // MARK: - Automatic sharing presentation

  override func loadView() {
    let root = UIView()
    root.backgroundColor = .systemBackground

    let spinner = UIActivityIndicatorView(style: .large)
    spinner.color = .label
    spinner.startAnimating()

    let title = UILabel()
    title.text = "X-Center ID"
    title.font = .preferredFont(forTextStyle: .title2)
    title.textColor = .label
    title.textAlignment = .center
    title.numberOfLines = 0

    let message = UILabel()
    message.text = "Preparing shared files…"
    message.font = .preferredFont(forTextStyle: .subheadline)
    message.textColor = .secondaryLabel
    message.textAlignment = .center
    message.numberOfLines = 0

    let stack = UIStackView(
      arrangedSubviews: [spinner, title, message]
    )
    stack.axis = .vertical
    stack.alignment = .center
    stack.spacing = 14
    stack.translatesAutoresizingMaskIntoConstraints = false

    root.addSubview(stack)

    NSLayoutConstraint.activate([
      stack.centerXAnchor.constraint(
        equalTo: root.safeAreaLayoutGuide.centerXAnchor
      ),
      stack.centerYAnchor.constraint(
        equalTo: root.safeAreaLayoutGuide.centerYAnchor
      ),
      stack.leadingAnchor.constraint(
        greaterThanOrEqualTo:
          root.safeAreaLayoutGuide.leadingAnchor,
        constant: 24
      ),
      stack.trailingAnchor.constraint(
        lessThanOrEqualTo:
          root.safeAreaLayoutGuide.trailingAnchor,
        constant: -24
      )
    ])

    view = root
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)

    // UIKit may present the extension repeatedly
    // during transitions. Process each invocation once.

    guard !shareStarted else { return }
    shareStarted = true

    handleShare()
  }

  private func showShareFailure(_ message: String) {
    let alert = UIAlertController(
      title: "Unable to share",
      message: message,
      preferredStyle: .alert
    )

    alert.addAction(
      UIAlertAction(
        title: "OK",
        style: .default
      ) { _ in
        self.close()
      }
    )

    present(alert, animated: true)
  }

  private func handleShare() {
    // Check access before loading potentially large
    // Photos or Files representations. A configured
    // identifier alone does not grant sandbox access.

    guard FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ) != nil else {
      showShareFailure(
        "Shared app storage is unavailable. The app and its share extension must have access to the same App Group. Check the final signing entitlements and provisioning profiles."
      )
      return
    }

    guard let items =
      extensionContext?.inputItems as? [NSExtensionItem],
      !items.isEmpty else {
      showShareFailure("No shareable files were supplied.")
      return
    }

    Task {
      let payload = await Task.detached(
        priority: .userInitiated
      ) {
        return await self.processInputItems(items)
      }.value

      guard !payload.isEmpty else {
        showShareFailure(
          "The shared storage is available, but this attachment could not be copied. Try an original file from Files."
        )
        return
      }

      guard saveToUserDefaults(payload) else {
        showShareFailure(
          "The files were prepared, but the handoff could not be saved in shared app storage."
        )
        return
      }

      // Preserve the existing Expo app handoff.
      // No attachment contents or credentials are
      // placed in the callback URL.

      openParentApp()
    }
  }

`+source.slice(end);

// Do not attempt to open the app after an unsuccessful
// shared payload write.

const saveStart=source.indexOf(
  '  private func saveToUserDefaults('
);

const saveEnd=source.indexOf(
  '  // MARK: - Provider Parsing',
  saveStart
);

assert.ok(saveStart>=0&&saveEnd>saveStart);

assert.ok(
  source.slice(saveStart,saveEnd).includes(
    'UserDefaults(suiteName: appGroupId)'
  )
);

source=source.slice(0,saveStart)+String.raw`
  private func saveToUserDefaults(
    _ payload: [SharePayload]
  ) -> Bool {
    guard FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ) != nil,
    let userDefaults = UserDefaults(suiteName: appGroupId),
    let encoded = try? JSONEncoder().encode(payload) else {
      return false
    }

    userDefaults.set(
      encoded,
      forKey: SHARE_INTO_DEFAULTS_KEY
    )

    return userDefaults.synchronize()
  }

`+source.slice(saveEnd);

assert.ok(!source.includes('SLComposeServiceViewController'));
assert.ok(!source.includes('override func didSelectPost'));
assert.ok(source.includes('private func openURL('));

await writeFile(file,source);

console.log('Prepared automatic iOS share presentation.');
