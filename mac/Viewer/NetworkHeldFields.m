// Field values and input checks shared by paused requests, responses and requests sent again.
#import "Network.h"
#import "NetworkHeld.h"
#import "Words.h"

/// What stands for a hidden value in what the parent shows.
static NSString *const kHidden = @"•••";

NSString *_Nullable MVHoldIdentity(NSDictionary *_Nullable entry) {
  NSDictionary *hold = entry[@"holding"];
  if (![hold isKindOfClass:NSDictionary.class]) return nil;
  return [NSString stringWithFormat:@"%@/%@/%@", entry[@"id"], hold[@"at"], hold[@"key"]];
}

/// The values `cleaned` hides of `real`, in their order: what stands in `real` where `cleaned` has its mark, found by the
/// words around each. None where `real` is not `cleaned` with them, or where two marks stand together.
static NSArray<NSString *> *_Nullable hiddenOf(NSString *real, NSString *cleaned) {
  NSArray<NSString *> *pieces = [cleaned componentsSeparatedByString:kHidden];
  // an empty string is no prefix or suffix to Foundation: a hidden value at either end has none to match
  if (pieces[0].length && ![real hasPrefix:pieces[0]]) return nil;
  NSMutableArray<NSString *> *values = [NSMutableArray array];
  NSUInteger at = pieces[0].length;
  for (NSUInteger i = 1; i < pieces.count; i++) {
    BOOL last = i + 1 == pieces.count;
    if (!last && !pieces[i].length) return nil;
    NSUInteger end = last ? real.length - MIN(real.length, pieces[i].length) : [real rangeOfString:pieces[i] options:0 range:NSMakeRange(at, real.length - at)].location;
    if (end == NSNotFound || end < at || (last && pieces[i].length && ![real hasSuffix:pieces[i]])) return nil;
    [values addObject:[real substringWithRange:NSMakeRange(at, end - at)]];
    at = end + pieces[i].length;
  }
  return values;
}

NSString *MVKeptEdit(NSString *typed, NSString *was, NSString *now) {
  if ([typed isEqual:was]) return now;
  BOOL hid = [was containsString:kHidden], hides = [now containsString:kHidden];
  if (hid && !hides) {
    // real values come: each hidden one a person left stands as it really is
    NSArray<NSString *> *values = hiddenOf(now, was), *mine = [typed componentsSeparatedByString:kHidden];
    if (!values || mine.count != values.count + 1) return typed;
    NSMutableString *out = [mine[0] mutableCopy];
    for (NSUInteger i = 0; i < values.count; i++) [out appendFormat:@"%@%@", values[i], mine[i + 1]];
    return out;
  }
  if (!hid && hides) {
    // real values go: each is hidden again in what was typed, and an edit they cannot be told in goes with them
    NSArray<NSString *> *values = hiddenOf(was, now);
    if (!values) return now;
    NSString *out = typed;
    for (NSString *value in values)
      if (value.length) out = [out stringByReplacingOccurrencesOfString:value withString:kHidden];
    return out;
  }
  return typed;
}

/// What the editor shows of a held request, field by field: its method, address and status, its headers a line each,
/// and its body, or what it is where it is no text to edit.
NSArray<NSString *> *MVHeldTexts(NSDictionary *held) {
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (NSDictionary *h in [held[@"headers"] isKindOfClass:NSArray.class] ? held[@"headers"] : @[]) [lines addObject:[NSString stringWithFormat:@"%@: %@", h[@"name"], h[@"value"]]];
  BOOL text = [held[@"body"] isKindOfClass:NSString.class];
  NSString *body = text ? held[@"body"] : [held[@"size"] integerValue] == 0 ? @""
                                                                            : MVFormat(@"%@, not text: it goes as it came", @[MVNetworkSize([held[@"size"] doubleValue])]);
  return @[[held[@"method"] description] ?: @"", [held[@"url"] description] ?: @"", held[@"status"] ? [held[@"status"] description] : @"", [lines componentsJoinedByString:@"\n"], body];
}

/// Method and header names share HTTP's token alphabet. The parent still checks the actual edits and their policy.
static BOOL isToken(NSString *word) {
  static NSCharacterSet *invalid;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    invalid = [NSCharacterSet characterSetWithCharactersInString:@"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&'*+-.^_`|~"].invertedSet;
  });
  return word.length && [word rangeOfCharacterFromSet:invalid].location == NSNotFound;
}

static NSString *trim(NSString *s) {
  return [s stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
}

BOOL MVHeldMethodValid(NSString *method) {
  return isToken(trim(method));
}

BOOL MVHeldStatusValid(NSString *status) {
  NSString *code = trim(status);
  NSCharacterSet *nonDigit = [NSCharacterSet characterSetWithCharactersInString:@"0123456789"].invertedSet;
  return code.length == 3 && [code rangeOfCharacterFromSet:nonDigit].location == NSNotFound && code.integerValue >= 100 && code.integerValue <= 599;
}

BOOL MVHeldAddressValid(NSString *value, NSString *_Nullable original) {
  NSString *address = trim(value);
  if ([address isEqual:original]) return YES;
  NSURLComponents *parts = [NSURLComponents componentsWithString:address];
  return parts.scheme.length && parts.host.length;
}

NSUInteger MVHeldInvalidHeader(NSString *headers, NSRange *bad) {
  NSUInteger offset = 0, number = 0;
  for (NSString *line in [headers componentsSeparatedByString:@"\n"]) {
    number++;
    if (trim(line).length) {
      NSRange colon = [line rangeOfString:@":"];
      if (colon.location == NSNotFound || !isToken(trim([line substringToIndex:colon.location]))) {
        *bad = NSMakeRange(offset, line.length);
        return number;
      }
    }
    offset += line.length + 1;
  }
  return 0;
}
