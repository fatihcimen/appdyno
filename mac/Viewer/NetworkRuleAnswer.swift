// What a rule answers in the server's place, in the form: its status with its words, its headers, and its body, as text
// with what is wrong with its JSON or as a file.
import AppKit

/// How high the body's text is at least and at most, and a line of it.
private let bodyLeast = 160.0, bodyMost = 420.0, bodyLine = 15.0, bodyInset = 20.0
/// The longest file read into the field, in bytes: past it a text view takes seconds.
private let fileMost = 1_000_000

final class RuleAnswer: NSStackView, NSTextFieldDelegate, NSTextViewDelegate {
  var onEdit: (() -> Void)?
  var onSubmit: (() -> Void)?
  private let status = MVSendField("networkRuleStatus", "200", "Status", NSNull(), #selector(submitted))
  private let statusSays = MVContentText("", .callout), statusNote = RuleNote()
  private let headers = RuleRows(
    "networkRuleHeader", title: "Headers", kinds: [RuleRowKind(key: "", title: "Header", name: "Name", value: "Value")],
    add: "Add Header")
  private var body = NSTextView()
  private let bodySays = MVContentText("", .sub)
  private var well = NSView()
  private let fileSays = MVContentText("", .callout)
  private let choose = MVPlaceButton("Use File…", "networkRuleUseFile", NSNull(), #selector(chooseFile))
  private let asText = MVPlaceButton("Edit as Text", "networkRuleFileText", NSNull(), #selector(editFile))
  private var high: NSLayoutConstraint?
  /// What of the server's body the rule was made of was not kept, in English, while its field is empty.
  private var lacking = ""
  /// The file the rule answers with, by its name as the rule has it; and whether its body was written as an empty one.
  private var file: String?
  private var isEmptied = false

  init() {
    super.init(frame: .zero)
    body = MVNetworkEditor("Answer Body", "networkRuleBody", &well)
    body.delegate = self
    high = well.heightAnchor.constraint(equalToConstant: bodyLeast)
    high?.isActive = true
    status.delegate = self
    for control in [status, choose, asText] as [NSControl] { control.target = self }
    statusSays.textColor = MVQuietColor()
    fileSays.lineBreakMode = .byTruncatingMiddle
    for said in [statusSays, bodySays, fileSays] {
      said.setContentCompressionResistancePriority(.init(1), for: .horizontal)
      said.setContentHuggingPriority(.init(1), for: .horizontal)
    }
    asText.toolTip = MVWord("Puts what the file says here, to change it for this rule alone")
    headers.onEdit = { [weak self] in self?.edited() }
    headers.onSubmit = { [weak self] in self?.onSubmit?() }
    let state = ruleLine(ruleName("Status"), [rulePlate(status, wide: 72), statusSays])
    let text = ruleLine(ruleName(MVWordFor("Body", "request")), [bodySays, fileSays, asText, choose])
    let column = ruleColumn([ruleColumn([state, statusNote], ruleWrongGap), headers, text, well], ruleRowGap)
    column.setCustomSpacing(ruleWrongGap + 2, after: text)
    MVPinEdges(column, self)
    saySelf()
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func show(_ form: RuleForm) {
    status.stringValue = form.status ?? ""
    headers.entries = form.headers
    body.string = setOut(form.body ?? "")
    isEmptied = form.body?.isEmpty == true
    file = form.file
    lacking = ""
    saySelf()
  }

  /// A rule made of a request whose body was kept in part, or not at all, has none, and says why.
  func lacks(_ kept: String?) {
    lacking = switch kept {
    case "part": "Only a part of the body was saved, so it was left out"
    case "none": "The body was not saved"
    default: ""
    }
    saySelf()
  }

  /// What its fields hold, put in `form`.
  func read(into form: inout RuleForm) {
    let said = status.stringValue
    form.status = said.isEmpty ? nil : said
    form.headers = headers.entries
    form.file = file
    form.body = body.string.isEmpty && !isEmptied ? nil : body.string
  }

  func say(_ problems: [RuleField: RuleProblem]) {
    statusNote.say(problems[.status])
    // with nothing written of an answer there is no status to name
    statusSays.isHidden = problems[.status] != nil
    headers.say { problems[.header($0)] }
  }

  /// Its first field, for the keyboard.
  var first: NSView { status }

  func field(ofHeader at: Int) -> NSView { headers.field(of: at) }

  private func edited() {
    saySelf()
    onEdit?()
  }

  /// The status's words, what the body is, and which of the text and the file it stands as.
  private func saySelf() {
    statusSays.stringValue = statusWords(status.stringValue.isEmpty ? "200" : status.stringValue)
    let read = file == nil ? bodyRead(body.string) : nil
    let isLacking = body.string.isEmpty && !lacking.isEmpty
    bodySays.stringValue = read?.says ?? (isLacking ? MVWord(lacking) : "")
    bodySays.textColor = read?.isWhole == false || isLacking ? MVOrange() : MVQuietColor()
    bodySays.isHidden = file != nil
    well.isHidden = file != nil
    fileSays.isHidden = file == nil
    asText.isHidden = file.map { !FileManager.default.isReadableFile(atPath: $0) } ?? true
    if let file {
      fileSays.stringValue = MVFormat("From %@", [(file as NSString).lastPathComponent])
      fileSays.toolTip = file
    }
    // no more of its lines are counted than the field grows by, at each key
    let lines = body.string.utf16.lazy.filter { $0 == 10 }.prefix(Int(bodyMost / bodyLine)).count + 1
    high?.constant = min(max(bodyLeast, Double(lines) * bodyLine + bodyInset), bodyMost)
  }

  @objc private func chooseFile() {
    if MVPlaceIsBehind() { MVOpenOutside("rule file panel") }
    guard !MVPlaceIsBehind(), let window else { return }
    let panel = NSOpenPanel()
    panel.message = MVWord("Choose the file the rule answers with")
    panel.beginSheetModal(for: window) { [weak self] answer in
      if answer == .OK, let path = panel.url?.path { self?.use(path) }
    }
  }

  func use(_ path: String) {
    file = path
    edited()
  }

  /// The file's own text in the field, which the rule then answers with: the file stays as it is.
  @objc private func editFile() {
    guard let file, let text = ruleText(ofFile: file) else {
      bodySays.isHidden = false
      bodySays.stringValue = MVWord("This file is no text, or is too long to edit here")
      return
    }
    self.file = nil
    body.string = setOut(text)
    edited()
    window?.makeFirstResponder(body)
  }

  @objc private func submitted() { onSubmit?() }

  func controlTextDidChange(_: Notification) { edited() }

  func textDidChange(_: Notification) {
    isEmptied = false
    edited()
  }
}

/// A long JSON in one line, as a server sends it, a value to a line, each written as it was: in one line no one finds a
/// value in it, and each key waits for the layout of all of it. What a rule holds in its own line is never as long.
private func setOut(_ text: String) -> String {
  guard text.utf16.count > 10_000, !text.contains("\n"), let read = JsonBody(text as NSString) else { return text }
  return CodeLines(read).text as String
}

/// What a status says in words; nothing for what is none.
func statusWords(_ status: String) -> String {
  guard let code = Int(status.trimmed), (100...599).contains(code) else { return "" }
  return code == 200 ? "OK" : HTTPURLResponse.localizedString(forStatusCode: code).capitalized
}

/// What a body is where it means to be JSON: whole, or the line of what is wrong with it. It may still be sent, as a
/// person tries what is made of a broken one.
func bodyRead(_ text: String) -> (says: String, isWhole: Bool)? {
  guard let first = text.first(where: { !$0.isWhitespace }), "{[".contains(first) else { return nil }
  let data = Data(text.utf8)
  do {
    _ = try JSONSerialization.jsonObject(with: data)
    return (MVWord("Valid JSON"), true)
  } catch {
    let at = (error as NSError).userInfo["NSJSONSerializationErrorIndex"] as? Int ?? data.count
    let line = data.prefix(at).reduce(1) { $1 == UInt8(ascii: "\n") ? $0 + 1 : $0 }
    return (MVFormat("Not valid JSON: line %@", [String(line)]), false)
  }
}

/// A file's text, where it is one a person would edit here.
func ruleText(ofFile path: String) -> String? {
  let size = (try? FileManager.default.attributesOfItem(atPath: path))?[.size] as? NSNumber
  guard let size, size.intValue <= fileMost else { return nil }
  return try? String(contentsOfFile: path, encoding: .utf8)
}
