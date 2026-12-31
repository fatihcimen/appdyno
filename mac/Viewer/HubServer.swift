// AI Clients' server for a client in a browser: its line, its token, and what giving those out means.
import AppKit

private let markSize = 14.0
private let hidden = "••••••••••••••••••••••••"

@objc @implementation extension MVServerPart {
  let view: NSView
  @nonobjc private final let mark = MVInk(symbol: "circle", color: MVQuietColor(), size: markSize)
  @nonobjc private final let listening = MVText("Off", .body)
  @nonobjc private final let tokenText = MVCodeText("")
  @nonobjc private final let power: NSButton
  @nonobjc private final let copyAddress: NSButton
  @nonobjc private final let showToken: NSButton
  @nonobjc private final let copyToken: NSButton
  /// The token and what it means to give it out, from Start on: nothing to know while the server is off.
  @nonobjc private final let whileOn = MVPlaceColumn([], 8)
  @nonobjc private final var address: String?
  @nonobjc private final var token: String?
  @nonobjc private final var failure: String?

  override init() {
    power = MVPlaceButton("Start Server", "serverPower", NSNull(), #selector(powerPressed))
    copyAddress = MVPlaceButton("Copy Address", "copyAddress", NSNull(), #selector(addressPressed))
    showToken = MVPlaceButton("Show", "showToken", NSNull(), #selector(tokenPressed))
    copyToken = MVPlaceButton("Copy", "copyToken", NSNull(), #selector(copyPressed))
    let renew = MVPlaceButton("New Token", "newToken", NSNull(), #selector(renewPressed))
    let about = MVParagraph("For an AI client in a browser.", .body)
    let state = MVMarkedRow(mark, listening, MVPlaceRow(listening, [copyAddress, power]))
    let section = MVPageSection("HTTP Server", [about, state, whileOn])
    section.setCustomSpacing(0, after: about)
    view = section
    super.init()
    for button in [power, copyAddress, showToken, copyToken, renew] { button.target = self }
    // an address, and what failed, as they are
    MVHoldContent(listening)
    let words = MVPlaceColumn([MVText("Token", .body), tokenText], 2)
    fill(MVCard(MVPlaceRow(words, [showToken, copyToken, renew]), 8))
    drawToken()
    draw(starting: false)
  }

  func heard(_ message: [AnyHashable: Any]) {
    if let why = message["serverFailed"] as? String {
      failure = MVFormat("The server could not start: %@", [why])
    }
    if let server = message["server"] as? [String: Any] {
      address = server["address"] as? String
      if address?.isEmpty == false { failure = nil }
      draw(starting: server["starting"] as? Bool ?? false)
    }
    if let said = message["token"] as? String {
      token = said
      drawToken()
    }
    if let text = message["copy"] as? String { copied(text) }
  }

  func hideToken() {
    token = nil
    drawToken()
  }

  /// The token over what a person should know before they give it and the address out.
  @nonobjc private final func fill(_ token: NSView) {
    let gives = MVParagraph(
      "Whoever has the address and the token drives your devices. Not just one app: they can read whatever a screen "
        + "shows, type, install and remove apps, open links, change settings, and read and write files on this Mac "
        + "where a tool takes a path.", .callout)
    let tunnel = MVParagraph(
      "This server listens on this Mac alone, and a browser client runs in its maker's cloud. A tunnel, which you run "
        + "and stop yourself, gives the server a public address. The client's maker sees what the tools return, so "
        + "assume it sees the screen.", .callout)
    let careful = MVParagraph(
      "Use a test device with test accounts, and stop the tunnel when you are done. If the address or the token got "
        + "out, make a new token.", .callout)
    let one = MVParagraph(
      "One client at a time: once it has called a tool, it holds the server until 10 minutes after its last call.",
      .callout)
    let whatGives = MVText("What a token gives", .strong), whatTunnel = MVText("What a tunnel means", .strong)
    for part in [token, whatGives, gives, whatTunnel, tunnel, careful, one] { whileOn.addArrangedSubview(part) }
    for heading in [whatGives, whatTunnel] { whileOn.setCustomSpacing(4, after: heading) }
    for part in [token, gives] { whileOn.setCustomSpacing(16, after: part) }
  }

  @nonobjc private final func draw(starting: Bool) {
    let shown = address.flatMap { $0.isEmpty ? nil : $0 }
    if let shown {
      mark.paint("circle.fill", color: MVGreen())
      listening.stringValue = MVFormat("Listening on %@", [shown])
    } else {
      mark.paint(failure == nil ? "circle" : "xmark.octagon.fill", color: failure == nil ? MVQuietColor() : MVRed())
      listening.stringValue = failure ?? MVWord("Off")
    }
    power.title = MVWord(shown != nil ? "Stop Server" : starting ? "Starting…" : "Start Server")
    power.isEnabled = !starting
    copyAddress.isHidden = shown == nil
    // read before the address can be copied, as it starts
    whileOn.isHidden = shown == nil && !starting
  }

  @nonobjc private final func drawToken() {
    tokenText.stringValue = token ?? hidden
    showToken.title = MVWord(token == nil ? "Show" : "Hide")
    tokenText.setAccessibilityLabel(MVWord(token == nil ? "Token, hidden" : "Token"))
  }

  /// A clipboard manager is asked not to keep this.
  @nonobjc private final func copied(_ text: String) {
    let board = MVPlaceBoard()
    MVCopyText(text, board)
    board.setString("", forType: NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType"))
    MVSayCopied(copyToken)
  }

  private func powerPressed(_: NSButton) {
    failure = nil
    MVAskClients(address?.isEmpty == false ? "stop" : "start", [:])
  }

  private func tokenPressed(_: NSButton) {
    if token == nil { MVAskClients("token", [:]) } else { hideToken() }
  }

  private func copyPressed(_: NSButton) { MVAskClients("copyToken", [:]) }

  private func renewPressed(_: NSButton) {
    hideToken()
    MVAskClients("renewToken", [:])
  }

  private func addressPressed(_ sender: NSButton) {
    guard let address else { return }
    MVCopyText(address, MVPlaceBoard())
    MVSayCopied(sender)
  }
}
