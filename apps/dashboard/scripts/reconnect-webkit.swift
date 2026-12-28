// SPDX-License-Identifier: AGPL-3.0-only
// macOS 14+ host for check-dashboard-reconnect.mjs, never a user's WebKit profile.
import AppKit
import WebKit

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
// The network process can keep the profile open even after the last web
// view is released. Remove this run's unique test store in a fresh process.
if CommandLine.arguments.count == 3, CommandLine.arguments[1] == "--cleanup",
   let testID = UUID(uuidString: CommandLine.arguments[2]) {
  let temporary = WKWebViewConfiguration()
  temporary.websiteDataStore = .nonPersistent()
  let host = WKWebView(frame: .zero, configuration: temporary)
  DispatchQueue.main.async {
    WKWebsiteDataStore.remove(forIdentifier: testID) { error in
      withExtendedLifetime(host) {
        if let error { print(error.localizedDescription); exit(1) }
        exit(0)
      }
    }
  }
  app.run()
  exit(1)
}
guard CommandLine.arguments.count == 3,
      let target = URL(string: CommandLine.arguments[1]), target.scheme == "http",
      target.host == "127.0.0.1", let port = target.port, target.path == "/files",
      CommandLine.arguments[2] == "temporary" || UUID(uuidString: CommandLine.arguments[2]) != nil else { exit(64) }

let config = WKWebViewConfiguration()
config.preferences.inactiveSchedulingPolicy = .none
let profile = UUID(uuidString: CommandLine.arguments[2])
if let profile {
  config.websiteDataStore = WKWebsiteDataStore(forIdentifier: profile)
} else {
  config.websiteDataStore = .nonPersistent()
}
// Match the foreground behavior of headless Chrome without opening a window.
config.userContentController.addUserScript(WKUserScript(source: """
  Object.defineProperty(document, 'hidden', {get: () => false});
  Object.defineProperty(document, 'visibilityState', {get: () => 'visible'});
  """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
let rules = #"""
  [{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},
   {"trigger":{"url-filter":"^http://127[.]0[.]0[.]1:\#(port)/"},"action":{"type":"ignore-previous-rules"}}]
  """#
let ruleID = "xid-reconnect-" + UUID().uuidString
let store = WKContentRuleListStore.default()!
var web: WKWebView?
var stopped = false
@MainActor func finish(_ status: Int32) {
  guard !stopped else { return }
  stopped = true
  web?.stopLoading()
  web = nil
  config.websiteDataStore = .nonPersistent()
  store.removeContentRuleList(forIdentifier: ruleID) { error in exit(error == nil ? status : 1) }
}

store.compileContentRuleList(forIdentifier: ruleID, encodedContentRuleList: rules) { rules, error in
  guard let rules, !stopped else { finish(1); return }
  config.userContentController.add(rules)
  web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 800), configuration: config)
  web?.load(URLRequest(url: target))
}
DispatchQueue.global().async {
  _ = FileHandle.standardInput.readData(ofLength: 1)
  DispatchQueue.main.async { finish(0) }
}
DispatchQueue.main.asyncAfter(deadline: .now()+200) { finish(1) }
app.run()
