import Foundation

// Inspired by LiveContainer's runtime group discovery.
// Only X-Center ID's dedicated group is eligible.

func xidAuthorizedShareGroup(
  configured: String?
) -> String? {
  let prefix = "group.com.xarber.authnjs.dashboard"

  func dedicated(_ value: String) -> Bool {
    if value == prefix { return true }

    guard value.hasPrefix(prefix + ".") else {
      return false
    }

    let suffix = String(
      value.dropFirst(prefix.count + 1)
    )

    return suffix.range(
      of: "^[A-Za-z0-9]{1,32}$",
      options: .regularExpression
    ) != nil
  }

  let manager = FileManager.default

  func accessible(_ group: String) -> Bool {
    dedicated(group) &&
      manager.containerURL(
        forSecurityApplicationGroupIdentifier: group
      ) != nil
  }

  if let configured, accessible(configured) {
    return configured
  }

  // A provisioning profile is discovery evidence only.
  // The actual container access check remains mandatory.

  guard let url = Bundle.main.url(
    forResource: "embedded",
    withExtension: "mobileprovision"
  ),
  let data = try? Data(contentsOf: url),
  data.count <= 2 * 1024 * 1024,
  let start = data.range(
    of: Data("<?xml".utf8)
  ),
  let end = data.range(
    of: Data("</plist>".utf8),
    options: [],
    in: start.lowerBound..<data.endIndex
  ),
  let plist = try? PropertyListSerialization.propertyList(
    from: data.subdata(
      in: start.lowerBound..<end.upperBound
    ),
    options: [],
    format: nil
  ),
  let profile = plist as? [String: Any],
  let entitlements =
    profile["Entitlements"] as? [String: Any],
  let groups =
    entitlements["com.apple.security.application-groups"]
      as? [String] else {
    return nil
  }

  let candidates = Set(
    groups.filter(accessible)
  )

  // Ambiguous groups must not silently be selected.

  return candidates.count == 1
    ? candidates.first
    : nil
}
