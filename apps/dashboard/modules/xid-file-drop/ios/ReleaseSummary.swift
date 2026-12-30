// SPDX-License-Identifier: AGPL-3.0-only
// This source is also compiled into the macOS helper. Each request gets a
// fresh context so a long release history never grows a model transcript.
import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

enum ReleaseSummary {
  static func generate(_ notes: String, language: String) async throws -> String? {
    guard !notes.isEmpty, notes.utf8.count <= 6000,
          ["en", "it", "es", "de", "fr", "pt"].contains(language) else { return nil }
    #if canImport(FoundationModels)
    if #available(iOS 26.0, macOS 26.0, *),
       case .available = SystemLanguageModel.default.availability,
       SystemLanguageModel.default.supportsLocale(Locale(identifier: language)) {
      let locale = Locale(identifier: "en")
      let name = locale.localizedString(forLanguageCode: language) ?? language
      let session = LanguageModelSession(instructions: """
        You write concise, friendly software release summaries for X-Center ID in \(name).
        Stay accurate about which actions work offline or require an internet connection.
        Keep the original features and limitations. Avoid exaggerated claims or promises.
        """)
      let prompt = """
        Release notes:
        \(notes)

        In your own words, what changed for the person using the app?
        Write one short paragraph in \(name), around 30 words. Mention each change briefly.
        Respond directly with the summary. No titles, bullets or version numbers.
        """
      #if compiler(>=6.4)
      let options = GenerationOptions(samplingMode: .greedy, maximumResponseTokens: 256)
      #else
      let options = GenerationOptions(sampling: .greedy, maximumResponseTokens: 256)
      #endif
      let response = try await session.respond(to: prompt, options: options)
      return response.content
    }
    #endif
    return nil
  }
}
