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
    Constant("supportsPins") { true }
    AsyncFunction("locate") { (promise: Promise) in
      DispatchQueue.main.async {
        let fix = ItemFix()
        self.fix = fix
        fix.locate(promise)
      }
    }
    View(XIDItemMapView.self) {
      Events("onChoose")
      Prop("markers") { (view: XIDItemMapView, encoded: String) in
        view.replace(encoded)
      }
      Prop("point") { (view: XIDItemMapView, point: [Double]) in
        guard point.count == 2 else { return }
        view.update(CLLocationCoordinate2D(latitude: point[0], longitude: point[1]))
      }
    }
  }
}

private struct ItemPins: Decodable {
  struct Pin: Decodable {
    let id: String
    let name: String
    let latitude: Double
    let longitude: Double
    let icon: String
    let photo: String?
    let offsetX: CGFloat?
    let offsetY: CGFloat?
  }
  let pins: [Pin]
  let selected: String
}

private final class ItemAnnotation: MKPointAnnotation {
  let item: ItemPins.Pin
  init(_ pin: ItemPins.Pin) {
    item = pin
    super.init()
    title = pin.name
    coordinate = CLLocationCoordinate2D(latitude: pin.latitude, longitude: pin.longitude)
  }
}

final class XIDItemMapView: ExpoView, MKMapViewDelegate {
  private let map = MKMapView()
  private var previous = ""
  private var selected = ""
  private var focusPending = false
  let onChoose = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    map.delegate = self
    map.showsUserLocation = false
    addSubview(map)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    map.frame = bounds
    if focusPending { fit() }
  }

  func replace(_ encoded: String) {
    guard previous != encoded,
          let value = try? JSONDecoder().decode(ItemPins.self, from: Data(encoded.utf8)) else { return }
    previous = encoded
    selected = value.selected
    let markers = value.pins.map { ItemAnnotation($0) }.filter { CLLocationCoordinate2DIsValid($0.coordinate) }
    map.removeAnnotations(map.annotations)
    map.addAnnotations(markers)
    fit()
  }

  private func fit() {
    focusPending = bounds.isEmpty
    guard !focusPending else { return }
    let items = map.annotations.compactMap { $0 as? ItemAnnotation }
    if let point = (items.first { $0.item.id == selected } ?? (items.count == 1 ? items.first : nil))?.coordinate {
      update(point)
    } else if !items.isEmpty {
      map.showAnnotations(items, animated: false)
    }
  }

  // Keep the previous single-point API for an older cached JS bundle.
  func update(_ point: CLLocationCoordinate2D) {
    guard CLLocationCoordinate2DIsValid(point) else { return }
    if previous.isEmpty {
      map.removeAnnotations(map.annotations)
      let marker = MKPointAnnotation()
      marker.coordinate = point
      map.addAnnotation(marker)
    }
    map.setRegion(MKCoordinateRegion(center: point, latitudinalMeters: 800, longitudinalMeters: 800), animated: false)
  }

  func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
    guard let pin = (annotation as? ItemAnnotation)?.item else { return nil }
    let view = mapView.dequeueReusableAnnotationView(withIdentifier: "trackedItem") ??
      MKAnnotationView(annotation: annotation, reuseIdentifier: "trackedItem")
    view.annotation = annotation
    view.canShowCallout = false
    view.displayPriority = .required
    view.accessibilityLabel = pin.name
    view.isAccessibilityElement = true
    view.accessibilityTraits = pin.id == selected ? [.button, .selected] : .button
    let names = ["cube":"shippingbox.fill", "bicycle":"bicycle", "car":"car.fill",
                 "headset":"headphones", "key":"key.fill", "bag":"bag.fill",
                 "phone-portrait":"iphone", "watch":"applewatch", "location":"location.fill",
                 "speedometer":"speedometer", "thermometer":"thermometer.medium",
                 "battery-half":"battery.50percent", "information-circle":"info.circle.fill"]
    let photo = pin.photo.flatMap { Data(base64Encoded: $0) }.flatMap { UIImage(data: $0) }
    let size: CGFloat = pin.id == selected ? 52 : 44
    let bounds = CGRect(x: 0, y: 0, width: size, height: size)
    view.image = UIGraphicsImageRenderer(size: bounds.size).image { _ in
      let ring = UIBezierPath(ovalIn: bounds)
      (pin.id == selected ? UIColor.systemBlue : UIColor.white).setFill()
      ring.fill()
      let inner = bounds.insetBy(dx: 3, dy: 3)
      UIBezierPath(ovalIn: inner).addClip()
      UIColor.white.setFill()
      UIRectFill(inner)
      if let photo {
        photo.draw(in: inner)
      } else {
        let symbol = UIImage(systemName: names[pin.icon] ?? "shippingbox.fill")?.withTintColor(.systemBlue)
        let dimension = symbol?.size ?? CGSize(width: 1, height: 1)
        let scale = (size * 0.53) / max(dimension.width, dimension.height)
        let w = dimension.width * scale, h = dimension.height * scale
        symbol?.draw(in: CGRect(x: (size-w)/2, y: (size-h)/2, width: w, height: h))
      }
    }
    view.centerOffset = CGPoint(x: pin.offsetX ?? 0, y: pin.offsetY ?? 0)
    view.layer.shadowColor = UIColor.black.cgColor
    view.layer.shadowOpacity = 0.22
    view.layer.shadowRadius = 4
    view.layer.shadowOffset = CGSize(width: 0, height: 2)
    return view
  }

  func mapView(_ mapView: MKMapView, didSelect view: MKAnnotationView) {
    guard let marker = view.annotation as? ItemAnnotation else { return }
    mapView.deselectAnnotation(marker, animated: false)
    onChoose(["id": marker.item.id])
  }
}
