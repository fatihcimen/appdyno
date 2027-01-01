// The screens a device showed, kept small while its window is open, so that a moment of its timeline can be looked at:
// made off the main thread from the picture that is on the window anyway, and held in this process's memory alone.
import AppKit
import VideoToolbox

private let apart = 0.5
/// The long side of a picture kept, and how finely it is pressed: the words of a phone's screen still read at it.
private let longest = 1200.0, quality = 0.62

private struct KeptScreen {
  let at: Double
  let data: Data
  /// Its numbers are the display's own, as the live picture of a surface that names no colours is shown.
  let isPlain: Bool

  var image: NSImage? {
    guard isPlain else { return NSImage(data: data) }
    guard let file = CGImageSourceCreateWithData(data as CFData, nil),
      let read = CGImageSourceCreateImageAtIndex(file, 0, nil),
      let plain = read.copy(colorSpace: CGColorSpaceCreateDeviceRGB())
    else { return nil }
    return NSImage(cgImage: plain, size: NSSize(width: plain.width, height: plain.height))
  }
}

@objc @implementation extension MVMoments {
  @nonobjc private final let lock = NSLock()
  @nonobjc private final let queue = DispatchQueue(label: "moments", qos: .utility)
  @nonobjc private final var screens: [KeptScreen] = []
  private final var held: UInt = 0
  private final var limit: UInt = 48 << 20
  @nonobjc private final var source: (() -> Any?)?
  private final var quarter: Int32 = 0
  /// One is to be kept a moment from now; and when the newest picture came.
  private final var isDue = false
  private final var newest = 0.0

  var latest: (() -> Any?)? {
    get { lock.withLock { source } }
    set { lock.withLock { source = newValue } }
  }
  var turns: Int32 {
    get { lock.withLock { quarter } }
    set { lock.withLock { quarter = newValue } }
  }
  var most: UInt {
    get { lock.withLock { limit } }
    set { lock.withLock { limit = newValue } }
  }
  var count: UInt { lock.withLock { UInt(screens.count) } }
  var bytes: UInt { lock.withLock { held } }

  /// At each picture, on the thread it came on: a number set, and a timer where none runs.
  func came() {
    let isFirst = lock.withLock {
      newest = Date().timeIntervalSince1970 * 1000
      defer { isDue = true }
      return !isDue
    }
    guard isFirst else { return }
    queue.asyncAfter(deadline: .now() + apart, execute: DispatchWorkItem { [weak self] in self?.keep() })
  }

  private final func keep() {
    let (source, turns, at) = lock.withLock {
      isDue = false
      return (self.source, quarter, newest)
    }
    guard let picture = source?() as CFTypeRef?, CFGetTypeID(picture) == CVPixelBufferGetTypeID() else { return }
    // its kind was asked just before
    let buffer = unsafeDowncast(picture, to: CVPixelBuffer.self)
    // a simulator's and an emulator's surface names no colours: taken for a video's they came out paler than live
    let names = [kCVImageBufferCGColorSpaceKey, kCVImageBufferTransferFunctionKey, kCVImageBufferICCProfileKey]
    let isPlain = !names.contains { CVBufferCopyAttachment(buffer, $0, nil) != nil }
    guard let data = autoreleasepool(invoking: { pressed(buffer, turns: Int(turns), isPlain: isPlain) }) else { return }
    lock.withLock {
      screens.append(KeptScreen(at: at, data: data, isPlain: isPlain))
      held += UInt(data.count)
      while held > limit, screens.count > 1 { held -= UInt(screens.removeFirst().data.count) }
    }
  }

  @nonobjc private final func index(by ms: Double) -> Int? {
    screens.isEmpty ? nil : max((screens.firstIndex { $0.at > ms } ?? screens.count) - 1, 0)
  }

  @objc(screenAt:) func screen(at ms: Double) -> NSImage? {
    lock.withLock { index(by: ms).map { screens[$0] } }?.image
  }

  @objc(cameBy:) func came(by ms: Double) -> Double { lock.withLock { index(by: ms).map { screens[$0].at } ?? 0 } }

  func forget() {
    lock.withLock {
      screens = []
      held = 0
    }
  }
}

/// A picture stood up, made small and pressed.
private func pressed(_ picture: CVPixelBuffer, turns: Int, isPlain: Bool) -> Data? {
  var made: CGImage?
  VTCreateCGImageFromCVPixelBuffer(picture, options: nil, imageOut: &made)
  guard var made, let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
  if isPlain { made = made.copy(colorSpace: space) ?? made }
  let isOdd = !turns.isMultiple(of: 2)
  let scale = min(longest / Double(max(made.width, made.height)), 1)
  let across = (Double(made.width) * scale).rounded(), down = (Double(made.height) * scale).rounded()
  let (wide, high) = isOdd ? (down, across) : (across, down)
  guard
    let paper = CGContext(
      data: nil, width: Int(wide), height: Int(high), bitsPerComponent: 8, bytesPerRow: 0, space: space,
      bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
  else { return nil }
  paper.interpolationQuality = .medium
  paper.translateBy(x: wide / 2, y: high / 2)
  paper.rotate(by: -Double(turns) * .pi / 2)
  paper.draw(made, in: CGRect(x: -across / 2, y: -down / 2, width: across, height: down))
  guard let small = paper.makeImage() else { return nil }
  let data = NSMutableData()
  guard let file = CGImageDestinationCreateWithData(data, "public.jpeg" as CFString, 1, nil) else { return nil }
  CGImageDestinationAddImage(file, small, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
  return CGImageDestinationFinalize(file) ? data as Data : nil
}
