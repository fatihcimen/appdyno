// The last frame of the welcome's movie, where the dragon has landed, cut to the dragon itself.
import AppKit
import AVFoundation

/// A part of the frame with less than this of its alpha is the movie's own empty room.
private let seen: UInt8 = 8

/// The frame's part that has the dragon in it; nil where it has none.
private func dragon(in frame: CGImage) -> CGImage? {
  let wide = frame.width, high = frame.height
  var alpha = [UInt8](repeating: 0, count: wide * high)
  let isDrawn = alpha.withUnsafeMutableBytes { bytes in
    let context = CGContext(
      data: bytes.baseAddress, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: wide,
      space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.alphaOnly.rawValue)
    context?.draw(frame, in: CGRect(x: 0, y: 0, width: wide, height: high))
    return context != nil
  }
  guard isDrawn else { return nil }
  var (left, right, top, bottom) = (wide, -1, high, -1)
  for (at, one) in alpha.enumerated() where one > seen {
    let (row, column) = at.quotientAndRemainder(dividingBy: wide)
    (left, right) = (min(left, column), max(right, column))
    (top, bottom) = (min(top, row), max(bottom, row))
  }
  if right < 0 { return nil }
  return frame.cropping(to: CGRect(x: left, y: top, width: right - left + 1, height: bottom - top + 1))
}

@objc @implementation extension MVDragon {
  var onNone: (() -> Void)?
  @nonobjc private final var isAsked = false, isNone = false

  @objc(initWithSide:)
  init(side: CGFloat) {
    super.init(frame: .zero)
    identifier = .init("roomDragon")
    wantsLayer = true
    layer?.contentsGravity = .resizeAspect
    widthAnchor.constraint(equalToConstant: side).isActive = true
    heightAnchor.constraint(equalToConstant: side).isActive = true
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  var stands: Bool { !isNone && MVWelcomeMovieURL() != nil }

  func read() {
    guard !isAsked, let movie = MVWelcomeMovieURL() else { return }
    isAsked = true
    let frames = AVAssetImageGenerator(asset: AVURLAsset(url: movie))
    (frames.requestedTimeToleranceBefore, frames.requestedTimeToleranceAfter) = (.zero, .zero)
    let end = CMTime(seconds: MVWelcomeStill, preferredTimescale: 600)
    frames.generateCGImageAsynchronously(for: end) { [weak self] frame, _, _ in
      let still = frame.flatMap(dragon(in:))
      DispatchQueue.main.async { [weak self] in self?.show(still) }
    }
  }

  @nonobjc private final func show(_ still: CGImage?) {
    layer?.contents = still
    isNone = still == nil
    if isNone { onNone?() }
  }
}
