import Flutter
import UIKit

/// A native field and button the Flutter page shows beside its own.
final class NativePanel: NSObject, FlutterPlatformView {
  private let root = UIStackView()
  private let button = UIButton(type: .system)
  private var taps = 0

  override init() {
    super.init()
    let field = UITextField()
    field.placeholder = "Native field"
    field.borderStyle = .roundedRect
    button.setTitle("Native button", for: .normal)
    button.addTarget(self, action: #selector(tapped), for: .touchUpInside)
    root.axis = .vertical
    root.addArrangedSubview(field)
    root.addArrangedSubview(button)
  }

  @objc private func tapped() {
    taps += 1
    button.setTitle("Native tapped \(taps)", for: .normal)
  }

  func view() -> UIView { root }
}

final class NativePanelFactory: NSObject, FlutterPlatformViewFactory {
  func create(withFrame frame: CGRect, viewIdentifier viewId: Int64, arguments args: Any?) -> FlutterPlatformView {
    NativePanel()
  }

  func createArgsCodec() -> FlutterMessageCodec & NSObjectProtocol {
    FlutterStandardMessageCodec.sharedInstance()
  }
}

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    engineBridge.pluginRegistry.registrar(forPlugin: "NativePanel")?
      .register(NativePanelFactory(), withId: "native-panel")
  }
}
