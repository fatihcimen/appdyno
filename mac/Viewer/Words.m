// The hub's words in the Mac's language. There is no bundle to hold system string files: a viewer is compiled from loose
// sources on first use. English is the key, so that what the parent sends for a command line and a window alike needs no
// second name, and a word is looked up at the label that shows it: one the table has not got stands in English.
#import "Words.h"

static BOOL gTestTurkish;

/// Where the bundle says the app speaks Turkish, macOS's own choice of its languages, so that its panels and the app's
/// words are in one: Turkish too for a person who has German before it. A viewer run from a package has no bundle.
BOOL MVTurkish(void) {
  static BOOL is;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSBundle *app = NSBundle.mainBundle;
    NSArray<NSString *> *languages = [app.localizations containsObject:@"tr"] ? app.preferredLocalizations : NSLocale.preferredLanguages;
    is = [languages.firstObject hasPrefix:@"tr"];
  });
  return is || gTestTurkish;
}

void MVTestTurkish(BOOL on) {
  gTestTurkish = on;
}

static NSLocale *locale(void) {
  return [NSLocale localeWithLocaleIdentifier:MVTurkish() ? @"tr_TR" : @"en_US"];
}

/// The tables whose rows with a `%@` are filled by name and never guessed from a label: Help's, the rules', whose
/// "%@ waits %@" would take a part of another's sentence, those of a request's card, as `%@ of %@` and `%@ before`, those
/// of the list's conditions, as `%@ is %@`, and what a call could not do.
static void eachNamed(void (^take)(const MVWordRow *, size_t)) {
  take(MVWordTableHelp, MVWordCountHelp);
  take(MVWordTableRules, MVWordCountRules);
  take(MVWordTableNetworkCard, MVWordCountNetworkCard);
  take(MVWordTableNetworkWhere, MVWordCountNetworkWhere);
  take(MVWordTableCalls, MVWordCountCalls);
}

/// Each other table in its order.
static void eachTable(void (^take)(const MVWordRow *, size_t)) {
  take(MVWordTable, MVWordCount);
  // where the Performance pane's rows stood, in the first table: Activity's "%@ ms" took its "at least %@ ms" when it
  // came after it
  take(MVWordTablePerf, MVWordCountPerf);
  take(MVWordTableClients, MVWordCountClients);
  take(MVWordTableConnect, MVWordCountConnect);
  take(MVWordTableDevice, MVWordCountDevice);
  take(MVWordTablePanes, MVWordCountPanes);
  // after the panes', where its rows stood, so that a general shape of its own is tried after theirs
  take(MVWordTableAccessibility, MVWordCountAccessibility);
  take(MVWordTableMenus, MVWordCountMenus);
  take(MVWordTablePaths, MVWordCountPaths);
  take(MVWordTablePool, MVWordCountPool);
  take(MVWordTableNetwork, MVWordCountNetwork);
  take(MVWordTableNetworkRoom, MVWordCountNetworkRoom);
  take(MVWordTableActivity, MVWordCountActivity);
  take(MVWordTableFlow, MVWordCountFlow);
  take(MVWordTableDesign, MVWordCountDesign);
  take(MVWordTableInspector, MVWordCountInspector);
  take(MVWordTableTests, MVWordCountTests);
  take(MVWordTableTimeline, MVWordCountTimeline);
  // last: a name with Remove before it would take the question “Remove …?” too
  take(MVWordTableHeard, MVWordCountHeard);
}

/// A table's rows that have a `%@`, or those that have none, by their English.
static void keep(NSMutableDictionary *all, const MVWordRow *table, size_t count, BOOL shaped) {
  for (size_t i = 0; i < count; i++)
    if (!strstr(table[i].en, "%@") != shaped) all[@(table[i].en)] = @(table[i].tr);
}

/// What has no `%@` is found at once; what has one is a pattern, in the table's order, so a longer row may stand first.
static NSDictionary<NSString *, NSString *> *exact(void) {
  static NSDictionary *words;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSMutableDictionary *all = [NSMutableDictionary dictionary];
    void (^take)(const MVWordRow *, size_t) = ^(const MVWordRow *table, size_t count) {
      keep(all, table, count, NO);
    };
    eachNamed(take);
    eachTable(take);
    words = all;
  });
  return words;
}

/// The rows with a `%@` that are filled by name and are no patterns: Help's "On %@" must take no line that merely begins
/// so.
static NSDictionary<NSString *, NSString *> *forms(void) {
  static NSDictionary *words;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSMutableDictionary *all = [NSMutableDictionary dictionary];
    eachNamed(^(const MVWordRow *table, size_t count) {
      keep(all, table, count, YES);
    });
    words = all;
  });
  return words;
}

/// The letter a pattern's sentence begins with and the one it ends with, 0 where a `%@` stands there: a sentence is tried
/// only against the patterns it could fit. Each tried against all 377 held the main thread 1.8 ms for a contrast finding.
typedef struct {
  unichar first, last;
} MVPatternEnds;

static const MVPatternEnds *gEnds;

static NSArray<NSArray *> *patterns(void) {
  static NSArray *rows;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSMutableArray *all = [NSMutableArray array];
    NSMutableData *ends = [NSMutableData data];
    void (^take)(const MVWordRow *, size_t) = ^(const MVWordRow *table, size_t count) {
      for (size_t i = 0; i < count; i++) {
        if (!strstr(table[i].en, "%@")) continue;
        NSString *escaped = [NSRegularExpression escapedPatternForString:@(table[i].en)];
        NSString *shape = [NSString stringWithFormat:@"^%@$", [escaped stringByReplacingOccurrencesOfString:@"%@" withString:@"([^,·]+?)"]];
        NSRegularExpression *english = [NSRegularExpression regularExpressionWithPattern:shape options:0 error:NULL];
        if (!english) continue;
        [all addObject:@[english, @(table[i].tr)]];
        NSArray<NSString *> *words = [@(table[i].en) componentsSeparatedByString:@"%@"];
        NSString *head = words.firstObject, *tail = words.lastObject;
        MVPatternEnds end = {head.length ? [head characterAtIndex:0] : 0, tail.length ? [tail characterAtIndex:tail.length - 1] : 0};
        [ends appendBytes:&end length:sizeof end];
      }
    };
    eachTable(take);
    rows = all;
    // kept as long as the process: the patterns are
    MVPatternEnds *kept = malloc(ends.length);
    memcpy(kept, ends.bytes, ends.length);
    gEnds = kept;
  });
  return rows;
}

/// Every row with a `%@`, by its English: a template whose values a caller puts in as they are.
static NSDictionary<NSString *, NSString *> *templates(void) {
  static NSDictionary *words;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSMutableDictionary *all = [NSMutableDictionary dictionary];
    void (^take)(const MVWordRow *, size_t) = ^(const MVWordRow *table, size_t count) {
      for (size_t i = 0; i < count; i++)
        if (strstr(table[i].en, "%@")) all[@(table[i].en)] = @(table[i].tr);
    };
    eachTable(take);
    [all addEntriesFromDictionary:forms()];
    words = all;
  });
  return words;
}

static NSString *_Nullable patternFor(NSString *english, BOOL keep);

/// What a pattern's `%@` stood for, each in its Turkish place. Kept, a part stays as it came unless it has the shape of a
/// sentence of the table itself, such as a count: what an app or a device names is never turned into a word that looks
/// the same.
static NSString *filled(NSString *turkishWords, NSTextCheckingResult *found, NSString *english, BOOL keep) {
  NSMutableString *out = [turkishWords mutableCopy];
  for (NSUInteger i = 1; i < found.numberOfRanges; i++) {
    NSString *given = [english substringWithRange:[found rangeAtIndex:i]];
    NSString *part = keep ? patternFor(given, YES) : MVInTurkish(given);
    if (!part) part = given;
    NSString *named = [NSString stringWithFormat:@"%%%lu$@", (unsigned long)i];
    // sought letter for letter: a search that weighs Turkish letters as a person reads them made a search of its own for
    // each, and was most of what was left
    if ([out rangeOfString:named options:NSLiteralSearch].location != NSNotFound) [out replaceOccurrencesOfString:named withString:part options:NSLiteralSearch range:NSMakeRange(0, out.length)];
    else [out replaceOccurrencesOfString:@"%@" withString:part options:NSLiteralSearch range:NSMakeRange(0, out.length)];
  }
  return out;
}

static NSString *_Nullable patternFor(NSString *english, BOOL keep) {
  NSArray<NSArray *> *rows = patterns();
  if (!english.length) return nil;
  NSRange all = NSMakeRange(0, english.length);
  unichar first = [english characterAtIndex:0], last = [english characterAtIndex:english.length - 1];
  // `$` stands before a line break that ends a sentence too: one that ends so is tried whatever its last letter
  BOOL broken = [NSCharacterSet.newlineCharacterSet characterIsMember:last];
  for (NSUInteger i = 0; i < rows.count; i++) {
    if ((gEnds[i].first && gEnds[i].first != first) || (gEnds[i].last && !broken && gEnds[i].last != last)) continue;
    NSTextCheckingResult *found = [rows[i][0] firstMatchInString:english options:0 range:all];
    if (found) return filled(rows[i][1], found, english, keep);
  }
  return nil;
}

/// A row's Turkish for the whole of it, by its words or by a pattern, or nil.
static NSString *_Nullable rowFor(NSString *english, BOOL keep) {
  return exact()[english] ?: patternFor(english, keep);
}

static NSString *say(NSString *english, BOOL keep) {
  if (!english.length) return english;
  NSString *whole = rowFor(english, keep);
  if (whole) return whole;
  // a source's note comes as a sentence goes on, and the table holds it as one begins
  NSRange first = [english rangeOfComposedCharacterSequenceAtIndex:0];
  NSString *head = [english substringWithRange:first];
  NSString *begun = [head isEqual:head.uppercaseString] ? nil : rowFor([head.uppercaseString stringByAppendingString:[english substringFromIndex:NSMaxRange(first)]], keep);
  if (begun) {
    NSRange its = [begun rangeOfComposedCharacterSequenceAtIndex:0];
    return [[[begun substringWithRange:its] lowercaseStringWithLocale:locale()] stringByAppendingString:[begun substringFromIndex:NSMaxRange(its)]];
  }
  // what is joined up is said a part at a time. Kept, a part is said only by its shape, such as a count: a label may hold
  // the join, as iOS joins a cell's name and its value in `Bluetooth, On`
  for (NSString *join in @[@" · ", @", "]) {
    NSArray<NSString *> *parts = [english componentsSeparatedByString:join];
    if (parts.count < 2) continue;
    NSMutableArray<NSString *> *said = [NSMutableArray array];
    for (NSString *part in parts) [said addObject:keep ? patternFor(part, YES) ?: part : say(part, NO)];
    return [said componentsJoinedByString:join];
  }
  return english;
}

NSString *MVInTurkish(NSString *english) {
  return say(english, NO);
}

NSString *MVWord(NSString *english) {
  return MVTurkish() ? MVInTurkish(english) : english;
}

NSString *MVWordFor(NSString *english, NSString *where) {
  return MVTurkish() ? exact()[[NSString stringWithFormat:@"%@ (%@)", english, where]] ?: MVInTurkish(english) : english;
}

NSString *MVSentence(NSString *english) {
  return MVTurkish() ? say(english, YES) : english;
}

NSString *MVFixSaid(NSString *fix) {
  NSRange tried = [fix rangeOfString:@" Tried " options:NSBackwardsSearch];
  if (tried.location == NSNotFound) return MVWord(fix);
  return [NSString stringWithFormat:@"%@\n%@", MVWord([fix substringToIndex:tried.location]), MVSentence([fix substringFromIndex:tried.location + 1])];
}

NSString *MVNoteWords(id text, id fix) {
  NSString *said = [text isKindOfClass:NSString.class] ? MVSentence(text) : @"";
  if (![fix isKindOfClass:NSString.class]) return said;
  return [NSString stringWithFormat:@"%@. %@.", MVCapitalized(said), MVCapitalized(MVSentence(fix))];
}

NSString *MVFindingWords(NSString *english) {
  if (!MVTurkish() || exact()[english]) return MVSentence(english);
  // its parts first, as a part's value may hold anything but a comma: `known 5; waived 2` is no `known %@`
  NSRange semi = [english rangeOfString:@"; "];
  if (semi.location != NSNotFound) return [@[MVFindingWords([english substringToIndex:semi.location]), MVFindingWords([english substringFromIndex:NSMaxRange(semi)])] componentsJoinedByString:@"; "];
  if (rowFor(english, YES)) return MVSentence(english);
  NSRange first = [english rangeOfString:@", "], at = first;
  if (first.location == NSNotFound) return MVSentence(english);
  // a part may hold the join, as `a link, an icon or a caret?` does: the first head the table holds, else the first
  while (at.location != NSNotFound && !rowFor([english substringToIndex:at.location], YES))
    at = [english rangeOfString:@", " options:0 range:NSMakeRange(NSMaxRange(at), english.length - NSMaxRange(at))];
  if (at.location == NSNotFound) at = first;
  return [@[MVFindingWords([english substringToIndex:at.location]), MVFindingWords([english substringFromIndex:NSMaxRange(at)])] componentsJoinedByString:@", "];
}

NSString *MVFormat(NSString *english, NSArray<NSString *> *values) {
  // a row with no `%@` is no template: it is said as MVWord says it, and one the table lacks stays as it came
  NSString *row = MVTurkish() ? templates()[english] : english;
  if (!row) row = [english containsString:@"%@"] ? english : MVInTurkish(english);
  NSMutableString *out = [row mutableCopy];
  // few templates give their values' places by number: the rest are not searched for one, as a long list says hundreds
  BOOL numbered = [row containsString:@"$@"];
  [values enumerateObjectsUsingBlock:^(NSString *value, NSUInteger at, __unused BOOL *stop) {
    NSRange place = numbered ? [out rangeOfString:[NSString stringWithFormat:@"%%%lu$@", (unsigned long)at + 1]] : NSMakeRange(NSNotFound, 0);
    if (place.location == NSNotFound) place = [out rangeOfString:@"%@"];
    if (place.location != NSNotFound) [out replaceCharactersInRange:place withString:value];
  }];
  return out;
}

NSString *MVDecimal(double value) {
  return [[NSString alloc] initWithFormat:@"%.1f" locale:locale(), value];
}

NSString *MVFolded(NSString *text) {
  // made once: a list narrowed as a person types folds every row's words at each key
  static NSLocale *english;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    english = [NSLocale localeWithLocaleIdentifier:@"en_US"];
  });
  NSString *plain = [text stringByFoldingWithOptions:NSCaseInsensitiveSearch | NSDiacriticInsensitiveSearch locale:english];
  return [plain stringByReplacingOccurrencesOfString:@"ı" withString:@"i"];
}

BOOL MVHoldsFolded(NSString *text, NSString *folded) {
  if (!text) return NO;
  // by no language, as any but Turkish has it: I is i's capital, and İ is an i with a mark
  if ([text rangeOfString:folded options:NSCaseInsensitiveSearch | NSDiacriticInsensitiveSearch range:NSMakeRange(0, text.length) locale:nil].location != NSNotFound) return YES;
  // a dotless i is a letter of its own there, and an i once folded
  return [text rangeOfString:@"ı" options:NSLiteralSearch].location != NSNotFound && [MVFolded(text) containsString:folded];
}

BOOL MVHoldsWords(NSString *text, NSString *words) {
  NSString *all = MVFolded(text);
  for (NSString *word in [MVFolded(words) componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceCharacterSet])
    if (word.length && ![all containsString:word]) return NO;
  return YES;
}

NSString *MVFigure(double value, int decimals) {
  return [[NSString alloc] initWithFormat:@"%.*f" locale:locale(), decimals, value];
}

NSString *MVCount(NSUInteger count) {
  NSNumberFormatter *format = [NSNumberFormatter new];
  format.numberStyle = NSNumberFormatterDecimalStyle;
  format.locale = locale();
  return [format stringFromNumber:@(count)] ?: @(count).stringValue;
}

NSString *MVPercent(double value) {
  NSString *number = value == round(value) ? [NSString stringWithFormat:@"%.0f", value] : MVDecimal(value);
  return MVTurkish() ? [@"%" stringByAppendingString:number] : [number stringByAppendingString:@"%"];
}

NSString *MVNeedsYou(NSString *client) {
  return client.length ? MVFormat(@"%@ needs you", @[client]) : MVWord(@"An agent needs you");
}

NSString *MVWithin(NSString *sentence) {
  if (!sentence.length) return sentence;
  NSString *first = [[sentence substringToIndex:1] lowercaseStringWithLocale:locale()];
  return [first stringByAppendingString:[sentence substringFromIndex:1]];
}

NSString *MVCapitalized(NSString *words) {
  NSString *first = [words componentsSeparatedByString:@" "].firstObject;
  // an app's id or a serial that begins a sentence stands as it came: dev.app, emulator-5554
  BOOL named = [first rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@".-_0123456789"]].location != NSNotFound;
  if (!words.length || named || ![first isEqual:first.lowercaseString]) return words;
  return [[words substringToIndex:1].uppercaseString stringByAppendingString:[words substringFromIndex:1]];
}
