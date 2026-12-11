import ExpoModulesCore
import Foundation
import UIKit
import PDFKit

public class XIDPdfModule: Module {
  public func definition() -> ModuleDefinition {
    Name("XIDPdf")

    View(XIDPdfView.self) {
      Events("onFailure")
      Prop("uri") { (view: XIDPdfView, uri: String) in
        view.openDocument(uri)
      }
    }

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


final class XIDPdfView: ExpoView {
  let onFailure = EventDispatcher()
  private let reader = PDFView(frame: .zero)
  private var currentURI = ""
  private var needsInitialFit = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)

    clipsToBounds = true

    reader.displayMode = .singlePageContinuous
    reader.displayDirection = .vertical
    reader.displaysPageBreaks = true
    reader.displayBox = .cropBox
    reader.autoScales = true
    reader.backgroundColor = .secondarySystemBackground

    addSubview(reader)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    reader.frame = bounds

    if needsInitialFit && bounds.width > 0 && bounds.height > 0 {
      reader.layoutIfNeeded()
      reader.autoScales = true

      let fit = reader.scaleFactorForSizeToFit

      if fit.isFinite && fit > 0 {
        reader.minScaleFactor = fit
        reader.maxScaleFactor = max(fit * 5, 2)
        reader.scaleFactor = fit
        needsInitialFit = false
      }
    }
  }

  func openDocument(_ uri: String) {
    guard uri != currentURI else { return }
    currentURI = uri

    reader.document = nil
    needsInitialFit = false

    guard let url = URL(string: uri),
          url.isFileURL,
          let cache = FileManager.default.urls(
            for: .cachesDirectory,
            in: .userDomainMask
          ).first else {
      fail("Invalid PDF location.")
      return
    }

    let local = url.standardizedFileURL.resolvingSymlinksInPath()
    let root = cache.standardizedFileURL.resolvingSymlinksInPath()
    let parent = local.deletingLastPathComponent()

    guard parent.deletingLastPathComponent().path == root.path,
          parent.lastPathComponent.hasPrefix("xid-preview-"),
          local.lastPathComponent == "document.pdf" else {
      fail("Invalid PDF cache location.")
      return
    }

    guard let values = try? local.resourceValues(
            forKeys: [.isRegularFileKey, .fileSizeKey]
          ),
          values.isRegularFile == true,
          let size = values.fileSize,
          size > 0,
          size <= 134217728 else {
      fail("Invalid PDF file.")
      return
    }

    guard let document = PDFDocument(url: local),
          !document.isLocked,
          document.pageCount > 0 else {
      fail("This PDF is damaged or password protected.")
      return
    }

    reader.document = document
    reader.autoScales = true
    needsInitialFit = true
    setNeedsLayout()
  }

  private func fail(_ message: String) {
    reader.document = nil
    onFailure(["message": message])
  }
}
