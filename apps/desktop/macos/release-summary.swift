// SPDX-License-Identifier: AGPL-3.0-only
import Foundation

@main
struct SummaryTool {
  struct Request: Decodable {
    let notes: String
    let language: String
  }

  static func main() async {
    let bytes = FileHandle.standardInput.readDataToEndOfFile()
    guard bytes.count <= 12288,
          let input = try? JSONDecoder().decode(Request.self, from: bytes) else { exit(2) }
    do {
      guard let text = try await ReleaseSummary.generate(input.notes, language: input.language) else { exit(3) }
      FileHandle.standardOutput.write(Data(text.utf8))
    } catch {
      // Do not turn unavailable resources or a declined response into a
      // crash report containing model inputs or operating system diagnostics.
      exit(4)
    }
  }
}
