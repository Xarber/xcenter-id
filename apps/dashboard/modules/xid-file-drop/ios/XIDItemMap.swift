import ExpoModulesCore
import MapKit
import CoreLocation

private final class ItemFix: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private var result: Promise?
  func locate(_ promise: Promise) {
    guard result == nil else { promise.reject("BUSY", "Already locating"); return }
    result = promise
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyBest
    if manager.authorizationStatus == .notDetermined {
      manager.requestWhenInUseAuthorization()
    } else { locationManagerDidChangeAuthorization(manager) }
    DispatchQueue.main.asyncAfter(deadline: .now()+25) { [weak self] in
      self?.finish(nil)
    }
  }
  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard result != nil else { return }
    switch manager.authorizationStatus {
    case .notDetermined: return
    case .authorizedAlways, .authorizedWhenInUse: manager.requestLocation()
    default: finish(nil)
    }
  }
  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    finish(locations.last { $0.horizontalAccuracy >= 0 && abs($0.timestamp.timeIntervalSinceNow) < 60 })
  }
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { finish(nil) }
  private func finish(_ location: CLLocation?) {
    guard let promise = result else { return }
    result = nil
    manager.delegate = nil
    if let point = location?.coordinate {
      promise.resolve([point.latitude, point.longitude])
    } else { promise.reject("NO_FIX", "Location unavailable") }
  }
}

public class XIDItemMapModule: Module {
  private var fix: ItemFix?
  public func definition() -> ModuleDefinition {
    Name("XIDItemMap")
    AsyncFunction("locate") { (promise: Promise) in
      DispatchQueue.main.async {
        let fix = ItemFix()
        self.fix = fix
        fix.locate(promise)
      }
    }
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
