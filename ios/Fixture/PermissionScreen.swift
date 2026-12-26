import Combine
import CoreLocation
import SwiftUI

/// Asks for the location: the system alert is the springboard's, over the app. Once it is allowed, where the device
/// says it is, as each fix comes.
struct PermissionScreen: View {
    final class Asker: NSObject, ObservableObject, CLLocationManagerDelegate {
        let manager = CLLocationManager()
        @Published var status = "?"
        @Published var place = "no location"
        override init() {
            super.init()
            manager.delegate = self
        }

        func locationManagerDidChangeAuthorization(_ locationManager: CLLocationManager) {
            switch locationManager.authorizationStatus {
            case .authorizedWhenInUse, .authorizedAlways: status = "Allowed"
            case .denied, .restricted: status = "Denied"
            default: status = "Not asked"
            }
        }

        func locationManager(_: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
            guard let at = locations.last?.coordinate else { return }
            place = String(format: "%.4f, %.4f", at.latitude, at.longitude)
        }
    }

    @StateObject private var asker = Asker()

    var body: some View {
        VStack(spacing: 12) {
            Button("Request location") { asker.manager.requestWhenInUseAuthorization() }
                .accessibilityIdentifier("ask_location")
            Text(asker.status).accessibilityIdentifier("permission_status")
            Text(asker.place).accessibilityIdentifier("location_now")
            Spacer()
        }
        .padding()
        .onAppear { asker.manager.startUpdatingLocation() }
    }
}
