import UIKit
import XCTest

extension Device {
    func screenshot(_ request: ShotRequest) throws -> Reply {
        let shot = XCUIScreen.main.screenshot()
        var image = shot.image
        let pixels = CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale)
        let factor = min(1, request.maxPx.map { $0 / max(pixels.width, pixels.height) } ?? 1)
        // a turned screen's picture is turned by its orientation alone, which pngData and jpegData leave out: drawn, it
        // stands as the interface does, at full size too
        if factor < 1 || image.imageOrientation != .up {
            let size = CGSize(width: (pixels.width * factor).rounded(), height: (pixels.height * factor).rounded())
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            image = UIGraphicsImageRenderer(size: size, format: format).image { _ in
                image.draw(in: CGRect(origin: .zero, size: size))
            }
        }
        let quality = Double(request.quality) / 100
        guard let data = request.png ? image.pngData() : image.jpegData(compressionQuality: quality) else {
            throw AgentError("INTERNAL", "the screenshot could not be encoded")
        }
        let w = Int(image.size.width * image.scale), h = Int(image.size.height * image.scale)
        return Reply(result: shotWire(w: w, h: h, png: request.png, bytes: data.count), binary: data)
    }

    /// The display `app` stands on, by its first window's word, where that is not the phone's first one.
    static func innerDisplay(of app: XCUIApplication, read: XCUIElementSnapshot) -> InnerDisplay? {
        let window = read.children.first
        guard EventShim.takesDisplay, let window, let id = said(window, "displayID"), id > 1 else { return nil }
        return InnerDisplay(id: UInt(id), turn: said(app, "interfaceOrientation") ?? 0, size: window.frame.size)
    }

    /// A number one of XCTest's objects has under a name that is not in its public interface; nil without it.
    static func said(_ object: Any?, _ name: String) -> Int? {
        guard let object = object as? NSObject, object.responds(to: NSSelectorFromString(name)) else { return nil }
        return object.value(forKey: name) as? Int
    }

    func foreground() -> [String: Any] {
        let (_, id) = front()
        return ["pkg": id]
    }

    /// UIInterfaceOrientation of the device now (`interfaceTurn`); nil while it lies flat.
    static func interfaceOrientation() -> Int? {
        interfaceTurn(device: XCUIDevice.shared.orientation.rawValue)
    }

    /// The turn synthesized keys go with: a key has no place on the screen, so a device lying flat may say none.
    static func keysOrientation() -> Int { interfaceOrientation() ?? 1 }

    /// The turn a touch goes with (`touchTurn`): a phone lying flat, by the app's shape in the last read; nil where
    /// none tells. Upright on the inner display of a foldable, where `EventShim` turns the points.
    func touchOrientation() -> Int? {
        if EventShim.inner != nil { return 1 }
        return touchTurn(device: XCUIDevice.shared.orientation.rawValue,
                  app: appFrame.map { (w: Double($0.width), h: Double($0.height)) },
                  pad: UIDevice.current.userInterfaceIdiom == .pad)
    }

    /// The device's turn as `orientation` takes it: 0 upright, 1 landscape left, 2 upside down, 3 landscape right;
    /// one lying flat, or not known, is 0.
    static func rotation() -> Int {
        switch XCUIDevice.shared.orientation {
        case .landscapeLeft: return 1
        case .portraitUpsideDown: return 2
        case .landscapeRight: return 3
        default: return 0
        }
    }

    func orientation(_ rotation: Int) {
        XCUIDevice.shared.orientation = [.portrait, .landscapeLeft, .portraitUpsideDown, .landscapeRight][rotation & 3]
    }
}
