import BackgroundTasks
import Foundation
import Security
import UserNotifications

enum XIDItemRefresh {
  static let identifier = "com.xarber.authnjs.dashboard.item-refresh"
  static var key: [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: identifier,
     kSecAttrAccount as String: "poll"]
  }
  static func enable(endpoint: String, ticket: String) throws {
    guard URL(string: endpoint)?.scheme == "https", ticket.count == 43 else { throw URLError(.badURL) }
    let bytes = try JSONEncoder().encode([endpoint,ticket])
    var entry = key
    entry[kSecValueData as String] = bytes
    entry[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    SecItemDelete(key as CFDictionary)
    guard SecItemAdd(entry as CFDictionary,nil) == errSecSuccess else { throw URLError(.cannotCreateFile) }
    try schedule()
  }
  static func schedule() throws {
    let request = BGAppRefreshTaskRequest(identifier: identifier)
    request.earliestBeginDate = Date(timeIntervalSinceNow: 900)
    try BGTaskScheduler.shared.submit(request)
  }
  static func register() {
    BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
      var query = key
      query[kSecReturnData as String] = true
      var result: CFTypeRef?
      guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
            let bytes = result as? Data,
            let values = try? JSONDecoder().decode([String].self, from: bytes), values.count == 2,
            let url = URL(string: values[0]), url.scheme == "https" else {
        task.setTaskCompleted(success: false)
        return
      }
      var request = URLRequest(url: url, timeoutInterval: 12)
      request.httpMethod = "POST"
      request.httpShouldHandleCookies = false
      request.setValue("application/json",forHTTPHeaderField: "Content-Type")
      request.httpBody = try? JSONEncoder().encode(["action":"poll","ticket":values[1]])
      let work = URLSession.shared.dataTask(with: request) { data,response,_ in
        let status = (response as? HTTPURLResponse)?.statusCode
        if status != 401 { try? schedule() }
        if status == 200, let data,
           let body = try? JSONDecoder().decode([String:Bool].self,from:data), body["pending"] == true {
          let content = UNMutableNotificationContent()
          content.title = "X-Center ID"
          content.body = "You have an account or tracked item update."
          UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString,content:content,trigger:nil)) { error in
            task.setTaskCompleted(success:error == nil)
          }
        } else { task.setTaskCompleted(success:status == 200) }
      }
      task.expirationHandler = { work.cancel() }
      work.resume()
    }
  }
}
