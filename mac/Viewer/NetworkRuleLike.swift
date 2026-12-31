// The answer of a request that worked, for a rule made of one like it that did not: a choice of the form's Then beside
// Answer, "Answer Like #31". Either answer stands in the form's fields as a person left it, whichever of the two they
// turn to, and what the rule asks of a request stays as it is.
import AppKit

struct RuleLike {
  /// The request the form was made of, and the one that worked like it.
  let request: Int, worked: String
  /// The one that worked is whose answer stands.
  var isChosen = false
  /// An answer as it was left, with what the capture lacks of its body.
  typealias Left = (form: RuleForm, lacks: String?)
  /// The answer that does not stand: none where the parent has not given it.
  var other: Left?
  /// The turn of each of the two that is asked of the parent and has not come: the one that worked is true.
  private var asked: [Bool: Int] = [:]
  /// The one that is to stand is among them, and the fields still have the other.
  var isAwaited: Bool { asked[isChosen] != nil }

  /// The parent's word of the request a form was made of, with the one that worked, which the window found.
  init?(_ told: [AnyHashable: Any]) {
    let origin = told["of"] as? [AnyHashable: Any], like = (origin?["like"] as? NSNumber)?.stringValue
    guard let id = origin?["id"] as? Int, let worked = like ?? told["worked"] as? String else { return nil }
    (request, self.worked, isChosen) = (id, worked, like != nil)
  }

  /// As it stands in a form opened again: what was asked for and had not come is asked for when a person turns to it.
  var settled: RuleLike {
    var like = self
    if isAwaited { (like.isChosen, like.other) = (!isChosen, nil) }
    like.asked = [:]
    return like
  }

  /// To the other answer, `left` being what stands: what is to stand instead, or else what asks the parent, once.
  mutating func turn(leaving left: Left, asking number: Int) -> (shown: Left?, ask: [AnyHashable: Any]?) {
    let comes = other
    // fields still waiting for their answer have the other's in them, which is no answer of this one
    other = isAwaited ? nil : left
    isChosen.toggle()
    if comes != nil || isAwaited { return (comes, nil) }
    asked[isChosen] = number
    var ask: [AnyHashable: Any] = ["id": request, "turn": number]
    if isChosen { ask["like"] = Int(worked) }
    return (nil, ask)
  }

  /// The answer of that turn has come: whether it is the one that is to stand, or none asked for here.
  mutating func came(_ number: Int) -> Bool? {
    guard let one = asked.first(where: { $0.value == number })?.key else { return nil }
    asked[one] = nil
    return one == isChosen
  }
}

extension RuleForm {
  /// This rule with what another answers.
  func answering(as other: RuleForm) -> RuleForm {
    var form = self
    (form.does, form.status, form.headers) = (.answer, other.status, other.headers)
    (form.body, form.file) = (other.body, other.file)
    return form
  }
}

/// A form a person closed with changes in it, as it stood.
struct LeftRule {
  let id, line: String?
  let maker: String
  let form: RuleForm
  let opened: NSDictionary
  let like: RuleLike?
  /// Its text where it stood as text.
  let text: String?
  let openedText: String
  let isInFields, isFromRequest: Bool
}

extension RuleEditor {
  /// An answer the form that is open asked for: it takes its place in the fields, and the rest stays as it was typed.
  /// One that comes when a person has turned back is kept for the next time they turn to it, and one that comes when
  /// they have closed the form opens none: with its turn it is a form's, and nobody else's.
  func takes(_ told: [AnyHashable: Any]) -> Bool {
    guard let number = (told["of"] as? [AnyHashable: Any])?["turn"] as? Int else { return false }
    guard var like = fields.like, let form = RuleForm(told["form"]).map(withItsText), let stands = like.came(number)
    else { return true }
    let lacks = told["lacks"] as? String
    if !stands { like.other = (form, lacks) }
    fields.like = like
    if stands, isOpen { fields.take(form, lacks: lacks) }
    return true
  }
}
