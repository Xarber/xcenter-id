import ExpoModulesCore
import Foundation
import UIKit
import PDFKit

public class XIDPdfModule: Module {
  public func definition() -> ModuleDefinition {
    Name("XIDPdf")

    AsyncFunction("renderPage") { (uri: String, index: Int) -> [String: Any] in
      func failure(_ message: String) -> NSError {
        NSError(domain: "XIDPdf", code: 1,
                userInfo: [NSLocalizedDescriptionKey: message])
      }

      guard let url = URL(string: uri), url.isFileURL,
            let cache = FileManager.default.urls(
              for: .cachesDirectory, in: .userDomainMask
            ).first else {
        throw failure("Invalid PDF location.")
      }

      let local = url.standardizedFileURL.resolvingSymlinksInPath()
      let root = cache.standardizedFileURL.resolvingSymlinksInPath()

      guard local.path.hasPrefix(root.path + "/xid-preview-") else {
        throw failure("Invalid PDF cache location.")
      }

      guard let document = PDFDocument(url: local),
            !document.isLocked,
            document.pageCount > 0 else {
        throw failure("This PDF is damaged or password protected.")
      }

      guard index >= 0, index < document.pageCount,
            let page = document.page(at: index) else {
        throw failure("PDF page unavailable.")
      }

      let bounds = page.bounds(for: .cropBox)
      let width = bounds.width
      let height = bounds.height

      guard width.isFinite, height.isFinite,
            width > 0, height > 0 else {
        throw failure("Invalid PDF page dimensions.")
      }

      let scale = 2000.0 / max(width, height)
      let size = CGSize(
        width: max(1, width * scale),
        height: max(1, height * scale)
      )

      let image = page.thumbnail(of: size, for: .cropBox)

      guard let jpeg = image.jpegData(compressionQuality: 0.88) else {
        throw failure("Could not render this PDF page.")
      }

      return [
        "pageCount": document.pageCount,
        "width": image.size.width,
        "height": image.size.height,
        "jpeg": jpeg.base64EncodedString()
      ]
    }
  }
}
