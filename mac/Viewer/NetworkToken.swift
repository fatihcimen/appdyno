// What a token says of itself: the parts of a JSON Web Token, read where a request's own values show, each claim by its
// name and a time in words beside its figure. Its signature is not checked, as only its server can.
import Foundation

private let token = try? NSRegularExpression(
  pattern: "(?<![A-Za-z0-9_-])(eyJ[A-Za-z0-9_-]+)\\.(eyJ[A-Za-z0-9_-]+)\\.[A-Za-z0-9_-]*")
/// The claims that are a time, in seconds since 1970.
private let times: Set<String> = ["exp", "iat", "nbf", "auth_time", "updated_at"]

/// A part of a token as JSON, by the letters an address may hold.
private func part(_ written: String) -> JsonBody? {
  let plain = written.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
  let whole = plain + String(repeating: "=", count: (4 - plain.utf8.count % 4) % 4)
  return Data(base64Encoded: whole).flatMap { String(data: $0, encoding: .utf8) }.flatMap { JsonBody($0 as NSString) }
}

/// When a claim is, and that it is past where the token ends by it.
private func when(_ claim: String, _ value: String, now: Date) -> String? {
  guard times.contains(claim), let seconds = Double(value), seconds > 0, seconds < 1e11 else { return nil }
  let at = Date(timeIntervalSince1970: seconds), format = DateFormatter()
  format.locale = Locale(identifier: MVTurkish() ? "tr_TR" : "en_GB")
  (format.dateStyle, format.timeStyle) = (.medium, .medium)
  let said = format.string(from: at)
  return claim == "exp" && at < now ? MVFormat("%@, expired", [said]) : said
}

/// The parts of each token some fields hold, one that stands in two of them once: a group to a token, by the field it
/// came in. A hidden value has none.
func tokenGroups(_ held: [Field], now: Date = Date()) -> [FieldGroup] {
  var seen: Set<String> = []
  return held.compactMap { field in
    let text = field.value as NSString
    guard let found = token?.firstMatch(in: field.value, range: NSRange(location: 0, length: text.length)),
      seen.insert(text.substring(with: found.range)).inserted
    else { return nil }
    let parts = [1, 2].compactMap { part(text.substring(with: found.range(at: $0))) }
    guard parts.count == 2 else { return nil }
    let claims = parts.flatMap { body in
      body.held(by: 0).map { at in
        let name = body.key(at), value = body.copied(at)
        return Field(name: name, value: value, about: when(name, value, now: now), isPart: true)
      }
    }
    return FieldGroup(title: MVFormat("Token in %@", [field.name]), fields: claims, counts: false)
  }
}
