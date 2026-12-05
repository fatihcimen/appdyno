// What the Device pane says to a person: what a choice offers, a language and region by its name, an answer.
#import "DeviceSaid.h"
#import "Words.h"

/// Those an app is most often tried in, and the right-to-left ones. One the device reads that none of these is joins
/// them as it is read.
static NSString *const kLocales[] = {@"en-US", @"en-GB", @"tr-TR", @"de-DE", @"fr-FR", @"es-ES", @"es-MX", @"it-IT", @"pt-BR", @"nl-NL", @"sv-SE",
                                     @"pl-PL", @"ru-RU", @"ar-SA", @"he-IL", @"hi-IN", @"ja-JP", @"ko-KR", @"zh-CN", @"zh-TW"};

NSArray<NSArray<NSString *> *> *MVLocales(void) {
  NSMutableArray *locales = [NSMutableArray array];
  for (size_t i = 0; i < sizeof kLocales / sizeof kLocales[0]; i++) [locales addObject:@[kLocales[i], MVLocaleName(kLocales[i])]];
  return [locales sortedArrayUsingComparator:^NSComparisonResult(NSArray *a, NSArray *b) {
    return [a[1] localizedStandardCompare:b[1]];
  }];
}

NSString *MVLocaleTag(NSString *read) {
  NSString *head = [[read componentsSeparatedByString:@" ("].firstObject componentsSeparatedByString:@","].firstObject;
  return [head stringByReplacingOccurrencesOfString:@"_" withString:@"-"];
}

NSString *MVLocaleName(NSString *tag) {
  return [[NSLocale localeWithLocaleIdentifier:MVWord(@"en-US")] localizedStringForLocaleIdentifier:tag] ?: tag;
}

NSString *MVScalePercent(NSString *scale) {
  return MVPercent(round(scale.doubleValue * 1000) / 10);
}

NSArray<NSArray<NSString *> *> *MVChoicesOf(NSString *name, BOOL android) {
  if ([name isEqual:@"locale"]) return MVLocales();
  if ([name isEqual:@"network"]) return @[@[@"full", @"Full Speed"], @[@"slow", @"Slow (EDGE)"]];
  if ([name isEqual:@"fold"]) return @[@[@"open", @"Unfolded"], @[@"closed", @"Folded"]];
  if ([name isEqual:@"display"]) return @[@[@"default", @"Default"], @[@"tablet", @"Tablet"]];
  if ([name isEqual:@"thermal"]) return @[@[@"nominal", @"Nominal"], @[@"fair", @"Fair"], @[@"serious", @"Serious"], @[@"critical", @"Critical"]];
  if ([name isEqual:@"color_filter"])
    return @[@[@"none", @"None"], @[@"grayscale", @"Grayscale"], @[@"protanopia", @"Protanopia"], @[@"deuteranopia", @"Deuteranopia"], @[@"tritanopia", @"Tritanopia"]];
  if (android) {
    NSMutableArray *scales = [NSMutableArray arrayWithObject:@[@"default", @"Default"]];
    for (NSString *scale in @[@"0.85", @"1.0", @"1.15", @"1.3", @"1.5", @"1.8", @"2.0"]) [scales addObject:@[scale, MVScalePercent(scale)]];
    return scales;
  }
  return @[
    @[@"extra-small", @"Extra Small"], @[@"small", @"Small"], @[@"medium", @"Medium"], @[@"large", @"Large (Default)"], @[@"extra-large", @"Extra Large"],
    @[@"extra-extra-large", @"Extra Extra Large"], @[@"extra-extra-extra-large", @"Extra Extra Extra Large"], @[@"accessibility-medium", @"Accessibility Medium"],
    @[@"accessibility-large", @"Accessibility Large"], @[@"accessibility-extra-large", @"Accessibility Extra Large"],
    @[@"accessibility-extra-extra-large", @"Accessibility Extra Extra Large"], @[@"accessibility-extra-extra-extra-large", @"Accessibility Extra Extra Extra Large"]
  ];
}

NSArray<NSArray<NSString *> *> *MVFoldChoices(NSArray *poses) {
  NSDictionary<NSString *, NSString *> *words = @{@"open": @"Unfolded", @"closed": @"Folded", @"half": @"Half Open", @"half_opened": @"Half Open", @"rear_display": @"Rear Display", @"dual": @"Both Displays"};
  NSMutableArray *choices = [NSMutableArray array];
  for (id pose in poses)
    if ([pose isKindOfClass:NSString.class]) [choices addObject:@[pose, words[pose] ?: pose]];
  return choices;
}

NSString *MVLocaleShort(NSString *read) {
  NSLocale *locale = [NSLocale localeWithLocaleIdentifier:MVLocaleTag(read)];
  NSString *language = [[NSLocale localeWithLocaleIdentifier:MVWord(@"en-US")] localizedStringForLanguageCode:locale.languageCode];
  if (!language.length) return read;
  return locale.countryCode.length ? [NSString stringWithFormat:@"%@ (%@)", language, locale.countryCode] : language;
}

static NSString *const kPuttingBack = @"Putting back ";

static MVConditionRow *_Nullable rowNamed(NSArray<MVConditionRow *> *rows, id name) {
  for (MVConditionRow *row in rows)
    if ([row.name isEqual:name]) return row;
  return nil;
}

NSDictionary *MVDeviceSpoken(NSDictionary *m, NSArray<MVConditionRow *> *rows) {
  NSMutableDictionary *said = [m mutableCopy];
  // a put back names a condition as it reaches it where the pane has its row: no person changed one it has none of, as
  // the keyboard's corrections typing turns off
  NSString *line = [m[@"line"] isKindOfClass:NSString.class] ? m[@"line"] : @"";
  NSRange comma = [line hasPrefix:kPuttingBack] ? [line rangeOfString:@", "] : NSMakeRange(NSNotFound, 0);
  if (comma.location != NSNotFound && !rowNamed(rows, [line substringWithRange:NSMakeRange(kPuttingBack.length, comma.location - kPuttingBack.length)]))
    said[@"line"] = [@"Putting back what changed" stringByAppendingString:[line substringFromIndex:comma.location]];
  // what it answered, and the line it says as it goes: a put back names each condition as it reaches it
  for (NSString *key in @[@"text", @"hint", @"line"]) {
    if (![said[key] isKindOfClass:NSString.class]) continue;
    NSMutableString *words = [said[key] mutableCopy];
    // only what has an underscore: network or call are words of a sentence too
    for (MVConditionRow *row in rows)
      if ([row.name containsString:@"_"]) [words replaceOccurrencesOfString:row.name withString:row.title options:NSCaseInsensitiveSearch range:NSMakeRange(0, words.length)];
    said[key] = words;
  }
  return said;
}

/// A preset's answer: each condition it set as its row now stands, and what the op skipped under it.
static NSDictionary *applied(NSMutableDictionary *said, NSString *name, NSDictionary *m, NSArray<MVConditionRow *> *rows) {
  NSMutableArray<NSString *> *set = [NSMutableArray array];
  for (NSDictionary *one in m[@"conditions"]) {
    MVConditionRow *row = [one isKindOfClass:NSDictionary.class] ? rowNamed(rows, one[@"name"]) : nil;
    if (row) [set addObject:[NSString stringWithFormat:@"%@ %@", row.title, row.state]];
  }
  if (!set.count) return said;
  NSArray<NSString *> *lines = [said[@"text"] componentsSeparatedByString:@"\n"];
  said[@"text"] = MVFormat(@"Applied %@: %@", @[name ?: @"", [set componentsJoinedByString:@", "]]);
  if (lines.count > 1) said[@"hint"] = [[lines subarrayWithRange:NSMakeRange(1, lines.count - 1)] componentsJoinedByString:@"\n"];
  return said;
}

NSDictionary *MVDeviceDone(NSDictionary *asked, NSDictionary *m, NSArray<MVConditionRow *> *rows, NSSet<NSString *> *before, NSSet<NSString *> *left) {
  // a certificate's answer is in a person's words already, and its row says whose
  if ([asked[@"what"] hasPrefix:@"deviceCa"]) return m;
  NSMutableDictionary *said = [MVDeviceSpoken(m, rows) mutableCopy];
  MVConditionRow *row = rowNamed(rows, asked[@"name"]);
  NSString *value = asked[@"value"];
  NSString *words = nil;
  if ([asked[@"name"] isEqual:@"preset"]) return applied(said, value, m, rows);
  if ([asked[@"what"] isEqual:@"deviceRestore"]) {
    // what could not go back, or another program's, is said by the op whole
    if (left.count) return said;
    NSMutableArray<NSString *> *back = [NSMutableArray array];
    for (MVConditionRow *each in rows)
      if ([before containsObject:each.name]) [back addObject:each.title];
    if ([before containsObject:@"certificate"]) [back addObject:MVWord(@"Certificate")];
    words = back.count ? MVFormat(@"Put back: %@", @[[back componentsJoinedByString:@", "]]) : MVWord(@"Nothing here was changed");
  } else if ([asked[@"what"] isEqual:@"deviceLocation"])
    words = MVWord(value ? @"The location is the real one again" : @"The location is set");
  else if (row.kind == MVRowBiometric)
    words = MVWord([value isEqual:@"match"] ? @"Answered with a match" : @"Answered with no match");
  else if (row.kind == MVRowCall)
    words = MVFormat([value hasPrefix:@"end "] ? @"The call from %@ ended" : @"A call from %@ is coming in", @[asked[@"number"] ?: @""]);
  else if (row.kind == MVRowSms)
    words = MVWord(@"The message came in");
  else if (!row)
    return said;
  else if (row.warning)
    words = MVFormat(@"%@ did not change: the device reads %@", @[row.title, row.state]);
  else
    words = MVFormat([m[@"moved"] boolValue] ? @"%@ is now %@" : @"%@ already reads %@", @[row.title, row.state]);
  said[@"text"] = words;
  // the op's hint is an agent's: a person's next step comes as `then`, as an open app's for a language
  said[@"hint"] = [m[@"then"] isKindOfClass:NSString.class] ? m[@"then"] : nil;
  return said;
}
