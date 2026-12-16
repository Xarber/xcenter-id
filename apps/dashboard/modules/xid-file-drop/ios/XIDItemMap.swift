import ExpoModulesCore
import MapKit

public class XIDItemMapModule: Module {
  public func definition() -> ModuleDefinition {
    Name("XIDItemMap")
    View(XIDItemMapView.self) {
      Prop("point") { (view: XIDItemMapView, point: [Double]) in
        guard point.count == 2 else { return }
        view.update(CLLocationCoordinate2D(latitude: point[0], longitude: point[1]))
      }
    }
  }
}

final class XIDItemMapView: ExpoView {
  private let map = MKMapView()
  private let marker = MKPointAnnotation()
  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    addSubview(map)
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    map.frame = bounds
  }
  func update(_ point: CLLocationCoordinate2D) {
    guard CLLocationCoordinate2DIsValid(point) else { return }
    marker.coordinate = point
    if map.annotations.isEmpty { map.addAnnotation(marker) }
    map.setRegion(MKCoordinateRegion(center: point, latitudinalMeters: 800, longitudinalMeters: 800), animated: false)
  }
}
