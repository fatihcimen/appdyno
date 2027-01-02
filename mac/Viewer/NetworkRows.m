// The rows of the Network pane's list: a request on one line, its mark, its status, its method, its path and how long
// it took; and one still under way as that. A colour says one thing: red that it failed, amber that it waits or was
// slowed, purple that a rule did it, and blue a method that writes. What its status does not say a mark does, by a
// shape of its own: a slash is one that never arrived, a diamond a rule's doing. A plain 404 or 500 has none, as its
// status stands in a chip, and a status whose answer then broke off has a cross in its own. And the kind of what came back, in the short name its column gives it.
#import "Network.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// What a rule or the throttle did to a request, by the op's word for it; nil where neither did anything.
static NSString *howEnglish(NSDictionary *e) {
  NSString *how = [e[@"how"] isKindOfClass:NSString.class] ? e[@"how"] : nil;
  return @{@"mocked": @"Answered by a rule", @"failed": @"Failed by a rule", @"delayed": @"Delayed by a rule", @"unmatched": @"Failed: no rule took it", @"sent": @"Sent to %@", @"lost": @"Lost by the throttle", @"passed": @"Host only", @"held": @"Paused by a rule", @"resent": @"Sent again from this Mac", @"changed": @"Changed by a rule"}[how ?: @""];
}

/// The same in a person's words.
static NSString *howWord(NSDictionary *e) {
  NSString *english = howEnglish(e);
  if (!english) return nil;
  return MVFormat(english, @[[e[@"to"] description] ?: @""]);
}

/// Whether a rule or the throttle ended it with no answer: nothing came back, and none of it is the server's.
static BOOL endedHere(NSDictionary *e) {
  return [@[@"failed", @"unmatched", @"lost"] containsObject:e[@"how"] ?: @""];
}

/// Whether what it ended with is its server's, or the way's to it: what a rule, a person or the throttle gave it says
/// nothing of them, where one a rule only delayed, changed or held ended as its server had it.
static BOOL endedThere(NSDictionary *e) {
  return ![e[@"made"] boolValue] && !endedHere(e) && ![e[@"how"] isEqual:@"mocked"];
}

static BOOL refusedOrLost(NSDictionary *e) {
  return [e[@"error"] length] || [e[@"status"] integerValue] >= 400;
}

BOOL MVNetworkProblem(NSDictionary *e) {
  return endedThere(e) && (refusedOrLost(e) || [e[@"graphqlErrors"] boolValue]);
}

BOOL MVNetworkWorked(NSDictionary *e) {
  return [e[@"status"] integerValue] > 0 && ![e[@"inFlight"] boolValue] && endedThere(e) && !MVNetworkProblem(e);
}

BOOL MVNetworkInside(NSDictionary *e) {
  return MVNetworkProblem(e) && !refusedOrLost(e);
}

/// How long a request took, or has been under way: one decimal while it ticks, so that the figure does not flicker.
static NSString *took(NSDictionary *e) {
  if (!e[@"ms"]) return nil;
  double ms = [e[@"ms"] doubleValue];
  if ([e[@"inFlight"] boolValue] && ms < 60000) return [MVFigure(ms / 1000, 1) stringByAppendingString:MVWord(@" s")];
  return MVNetworkTook(ms);
}

NSString *MVNetworkFigures(NSDictionary *e) {
  if ([e[@"holding"] isKindOfClass:NSDictionary.class]) return MVWord([e[@"holding"][@"at"] isEqual:@"answer"] ? @"Response paused" : @"Request paused");
  // a socket or a stream is open, and waits for nothing
  if ([e[@"inFlight"] boolValue]) return MVFormat([e[@"kind"] isKindOfClass:NSString.class] ? @"Open for %@" : @"In flight for %@", @[took(e) ?: @""]);
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  BOOL here = endedHere(e);
  // one a rule or the throttle ended has no status, no time and no size of its own: only what was done to it
  if ([e[@"status"] integerValue] > 0) [parts addObject:[e[@"status"] description]];
  if (e[@"ms"] && !here) [parts addObject:took(e)];
  if (e[@"packets"]) [parts addObject:MVWord([NSString stringWithFormat:@"%@ packets", e[@"packets"]])];
  if (e[@"bytes"] && !here && ([e[@"bytes"] doubleValue] > 0 || !e[@"url"])) [parts addObject:MVNetworkSize([e[@"bytes"] doubleValue])];
  if ([e[@"error"] length] && !here) [parts addObject:MVFormat(@"Failed: %@", @[e[@"error"]])];
  if (howWord(e)) [parts addObject:howWord(e)];
  // what of a rule could not be set, and why, as an agent reads it beside `changed`
  if ([e[@"unset"] isKindOfClass:NSString.class] && [e[@"unset"] length]) [parts addObject:MVFormat(@"Not set: %@", @[MVSentence(e[@"unset"])])];
  // a rule that asks what the body holds passed it over unread, which reads as a rule that does not work
  if ([e[@"unasked"] isKindOfClass:NSString.class]) [parts addObject:MVWord(@"A rule could not look in its body: over 4 MB, or sent in a way that cannot be read whole")];
  return [parts componentsJoinedByString:@" · "];
}

NSString *MVNetworkKey(NSDictionary *e, NSUInteger at) {
  return [e[@"id"] isKindOfClass:NSNumber.class] ? [e[@"id"] stringValue] : @(at).stringValue;
}

NSUInteger MVNetworkPlaceOf(NSArray<NSDictionary *> *entries, NSString *_Nullable key) {
  if (!key) return NSNotFound;
  NSNumber *number = @(key.integerValue);
  BOOL plain = [number.stringValue isEqual:key];
  NSUInteger at = 0;
  for (NSDictionary *one in entries) {
    if ([one isKindOfClass:NSDictionary.class]) {
      id own = one[@"id"];
      BOOL same = plain && [own isKindOfClass:NSNumber.class] ? [own isEqual:number] : [MVNetworkKey(one, at) isEqual:key];
      if (same) return at;
    }
    at++;
  }
  return NSNotFound;
}

/// A failure's reason in a row's few words: by the transport's number, else by the words a file or this tool gives it.
/// One not known stands as it came, and the card and the search have each whole.
static NSString *reason(NSDictionary *e) {
  static const struct {
    NSInteger code;
    NSString *__unsafe_unretained words, *__unsafe_unretained says;
  } known[] = {
      {-1001, @"the request timed out", @"Timed out"},
      {-1003, @"a server with the specified hostname could not be found", @"Server not found"},
      {-1004, @"could not connect to the server", @"Could not connect"},
      {-1005, @"the network connection was lost", @"Connection lost"},
      {-1009, @"the internet connection appears to be offline", @"No internet connection"},
      {-1200, @"an ssl error has occurred", @"No secure connection"},
      {-999, @"cancelled", @"Cancelled"},
      {0, @"the app ended before it did", @"The app ended first"},
  };
  NSString *error = e[@"error"];
  NSInteger code = [e[@"code"] isKindOfClass:NSNumber.class] ? [e[@"code"] integerValue] : 0;
  for (size_t i = 0; i < sizeof known / sizeof known[0]; i++)
    if ((code && code == known[i].code) || [error.lowercaseString hasPrefix:known[i].words]) return MVWord(known[i].says);
  return error;
}

NSString *MVNetworkAside(NSDictionary *e) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  // an operation names its request better than the query that carried it
  NSString *asked = [e[@"operation"] isKindOfClass:NSString.class] ? e[@"operation"] : e[@"apart"];
  if ([asked isKindOfClass:NSString.class] && asked.length) [parts addObject:asked];
  if ([e[@"graphqlErrors"] boolValue]) [parts addObject:MVWord(@"GraphQL errors")];
  // The headers can arrive before a transfer fails. Keep the HTTP status and explain the broken transfer beside the path.
  if ([e[@"error"] isKindOfClass:NSString.class] && [e[@"error"] length] && !endedHere(e)) [parts addObject:reason(e)];
  return parts.count ? [parts componentsJoinedByString:@" · "] : nil;
}

BOOL MVNetworkPaused(NSDictionary *e) {
  return [e[@"holding"] isKindOfClass:NSDictionary.class];
}

BOOL MVNetworkByRule(NSDictionary *e) {
  return !MVNetworkPaused(e) && [@[@"mocked", @"failed", @"unmatched", @"delayed", @"changed", @"sent"] containsObject:e[@"how"] ?: @""];
}

/// Whether the app itself let go of a request: by the transport's number, or in the words the proxy has for it.
static BOOL letGo(NSDictionary *e) {
  if ([e[@"code"] isKindOfClass:NSNumber.class] && [e[@"code"] integerValue] == NSURLErrorCancelled) return YES;
  NSString *error = [e[@"error"] description].lowercaseString;
  return [error hasPrefix:@"cancelled"] || [error hasPrefix:@"the app closed the connection before the end"];
}

BOOL MVNetworkBroke(NSDictionary *e) {
  // a connection of a proxy's names no request, and has no status of one
  if ([e[@"status"] integerValue] <= 0 || [e[@"inFlight"] boolValue] || MVNetworkPaused(e) || [e[@"method"] isEqual:@"CONNECT"]) return NO;
  return [e[@"how"] isEqual:@"failed"] || (MVNetworkEndOf(e) == MVNetworkEndCut && !letGo(e));
}

NSColor *MVNetworkStatusHue(NSDictionary *e) {
  if (MVNetworkPaused(e)) return MVOrange();
  if ([e[@"inFlight"] boolValue]) return nil;
  NSString *how = [e[@"how"] isKindOfClass:NSString.class] ? e[@"how"] : @"";
  if ([how isEqual:@"lost"]) return MVOrange();
  // a rule or a person gave it: the figure is theirs, and says nothing of the server
  if ([e[@"made"] boolValue] || [@[@"mocked", @"failed", @"unmatched"] containsObject:how]) return MVAgent();
  NSInteger status = [e[@"status"] integerValue];
  return status >= 400 || MVNetworkBroke(e) || (status <= 0 && [e[@"error"] length]) ? MVMarkRed() : nil;
}

NSColor *MVNetworkMethodInk(NSString *_Nullable method) {
  return [@[@"POST", @"PUT", @"PATCH", @"DELETE"] containsObject:method.uppercaseString ?: @""] ? MVAccent() : MVQuietColor();
}

/// The mark of how a request stands, where its status does not say that, and its colour: none for the dull majority
/// that went well, nor for one its server refused, whose figure in its chip says so.
static void mark(MVRow *row, NSDictionary *e) {
  NSInteger status = [e[@"status"] integerValue];
  NSString *how = [e[@"how"] isKindOfClass:NSString.class] ? e[@"how"] : nil;
  if (MVNetworkPaused(e)) {
    // still, as it waits for a person: no motion says it is under way
    row.symbol = @"pause.circle.fill";
    row.tint = MVMarkAmber();
  } else if ([e[@"inFlight"] boolValue] && [e[@"kind"] isKindOfClass:NSString.class]) {
    // a socket or a stream stands open for as long as the app wants it: nothing is waited for
    row.symbol = @"dot.radiowaves.left.and.right";
  } else if ([e[@"inFlight"] boolValue]) {
    // motion alone says it is under way, and an hourglass for a person who asked for less motion
    row.symbol = @"hourglass";
    row.spins = YES;
  } else if ([how isEqual:@"lost"]) {
    row.symbol = @"tortoise.fill";
    row.tint = MVMarkAmber();
  } else if (MVNetworkInside(e)) {
    // answered well by its status, with the errors inside what it says: a rule that only delayed it is said beside it
    row.symbol = @"exclamationmark.bubble.fill";
    row.tint = MVMarkRed();
  } else if ([how isEqual:@"resent"]) {
    // a request of this Mac's own, not the app's
    row.symbol = @"arrow.clockwise.circle.fill";
    row.tint = MVAgent();
  } else if ([how isEqual:@"passed"]) {
    // through, unread: no rule's doing, and nothing that went wrong
    row.symbol = @"lock.fill";
  } else if (how) {
    row.symbol = endedHere(e) ? @"xmark.diamond.fill" : @"arrow.triangle.turn.up.right.diamond.fill";
    row.tint = MVAgent();
  } else if ([e[@"error"] length]) {
    row.symbol = @"wifi.slash";
    row.tint = MVMarkRed();
  } else if (status >= 400) {
    row.tint = MVMarkRed();
  } else if (status >= 300) {
    row.symbol = @"arrow.turn.down.right";
  }
}

NSString *MVNetworkPlain(id _Nullable address) {
  static NSCharacterSet *sound;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    // all of ASCII that stands in an address, `%` too: what is escaped already is not escaped again
    NSMutableCharacterSet *set = [NSMutableCharacterSet characterSetWithRange:NSMakeRange('!', '~' - '!' + 1)];
    [set removeCharactersInString:@"\"<>\\^`{|}"];
    sound = [set copy];
  });
  return [address isKindOfClass:NSString.class] ? [address stringByAddingPercentEncodingWithAllowedCharacters:sound] ?: @"" : @"";
}

MVRow *MVNetworkRow(NSDictionary *e, NSUInteger at) {
  MVRow *row = [MVRow new];
  row.key = MVNetworkKey(e, at);
  row.entry = e;
  row.detail = MVNetworkFigures(e);
  NSString *url = [e[@"url"] isKindOfClass:NSString.class] ? e[@"url"] : nil;
  if (!url) {
    row.host = [e[@"host"] description];
    row.title = [NSString stringWithFormat:@"%@ · %@", MVWord([e[@"direction"] description] ?: @""), MVSentence([e[@"host"] description] ?: @"")];
    row.symbol = @"chart.bar";
    row.ends = row.detail;
    return row;
  }
  // its host is the heading it stands under
  NSURL *parsed = [NSURL URLWithString:MVNetworkPlain(url)];
  NSString *where = parsed.host ? (parsed.path.length ? parsed.path : @"/") : url;
  // a connection through a proxy names no request of its own, only its host: one that passed unread says so
  BOOL passed = [e[@"how"] isEqual:@"passed"], tunnel = passed || [e[@"method"] isEqual:@"CONNECT"];
  NSString *host = parsed.host ?: url;
  row.host = !parsed.host ? [e[@"host"] description] : parsed.port ? [NSString stringWithFormat:@"%@:%@", parsed.host, parsed.port]
                                                                   : parsed.host;
  row.method = tunnel ? nil : [e[@"method"] description] ?
                                                         : @"GET";
  row.line = passed ? [NSString stringWithFormat:@"%@ · %@", host, MVWord(@"Host only")] : tunnel ? host
                                                                                                  : where;
  row.title = tunnel ? row.line : [NSString stringWithFormat:@"%@ %@", row.method, where];
  row.help = [NSString stringWithFormat:@"#%@ %@", row.key, url];
  NSInteger status = [e[@"status"] integerValue];
  BOOL here = endedHere(e), flying = [e[@"inFlight"] boolValue];
  row.bad = MVNetworkProblem(e);
  // a connection's words stand where a status would: it has none of a request's
  if (status > 0 && !tunnel) row.code = @(status).stringValue;
  row.strong = status >= 400 || [e[@"how"] isKindOfClass:NSString.class];
  // one a rule ended took no time of its own; one that timed out took all it waited
  row.ends = here || (!flying && [e[@"error"] length] && status == 0 && [e[@"ms"] doubleValue] <= 0) ? @"—" : took(e);
  mark(row, e);
  row.aside = MVNetworkAside(e);
  // the op's own words for how a request stands, in English and in Turkish whatever the window speaks: a person
  // types `problems`, `failed`, `başarısız`, `5xx` or `mocked`, and `#12` for the request an agent named
  NSMutableArray<NSString *> *finds = [NSMutableArray arrayWithObjects:url, [@"#" stringByAppendingString:row.key], nil];
  if (status >= 100) [finds addObject:[NSString stringWithFormat:@"%ldxx", (long)(status / 100)]];
  for (NSString *word in @[row.bad ? @"failed" : @"", row.bad ? @"Problems" : @"", flying ? @"in flight" : @"", [e[@"how"] isKindOfClass:NSString.class] ? e[@"how"] : @""])
    if (word.length) [finds addObjectsFromArray:@[word, MVInTurkish(word)]];
  if ([e[@"graphqlErrors"] boolValue]) [finds addObjectsFromArray:@[@"GraphQL errors", MVInTurkish(@"GraphQL errors")]];
  if (row.aside) [finds addObject:row.aside];
  if (row.bad && [e[@"error"] isKindOfClass:NSString.class]) [finds addObject:e[@"error"]];
  row.finds = [finds componentsJoinedByString:@" "];
  // what a screen reader says of the row: how it stands in words, as its mark is no word
  NSMutableArray<NSString *> *says = [NSMutableArray arrayWithObject:row.title];
  // a reason is said with the figures below; an answer with errors inside did come, and says those
  BOOL failed = row.bad && !MVNetworkInside(e);
  if (row.aside && !failed) [says addObject:[row.aside stringByReplacingOccurrencesOfString:@" · " withString:@", "]];
  if (failed) [says addObject:MVWord(@"failed")];
  if (MVNetworkBroke(e)) [says addObject:MVWord(@"cut off")];
  if (row.detail.length) [says addObject:[row.detail stringByReplacingOccurrencesOfString:@" · " withString:@", "]];
  row.says = [says componentsJoinedByString:@", "];
  return row;
}

NSUInteger MVNetworkInsides(NSArray<MVRow *> *rows) {
  return [rows indexesOfObjectsPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
           return row.bad && MVNetworkInside(row.entry);
         }]
      .count;
}

NSUInteger MVNetworkUnderWay(NSArray<MVRow *> *rows) {
  return [rows indexesOfObjectsPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
           return [row.entry[@"inFlight"] boolValue];
         }]
      .count;
}

NSUInteger MVNetworkBad(NSArray<MVRow *> *rows) {
  // by a block, as a predicate's key path read thousands of rows' `bad` by name
  return [rows indexesOfObjectsPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
           return row.bad;
         }]
      .count;
}

/// The extensions a kind is known by, as the column says them.
static NSSet<NSString *> *knownKinds(void) {
  static NSSet<NSString *> *known;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    known = [NSSet setWithArray:@[@"json", @"png", @"jpg", @"jpeg", @"gif", @"webp", @"heic", @"svg", @"js", @"css", @"html", @"xml", @"txt", @"woff", @"woff2", @"ttf", @"mp4", @"m3u8", @"pdf"]];
  });
  return known;
}

NSArray<NSString *> *MVNetworkTypeWords(void) {
  return [@[@"WebSocket", @"SSE", MVWord(@"Form"), MVWord(@"Text")] arrayByAddingObjectsFromArray:knownKinds().allObjects];
}

/// The kind of what came back, in its usual short name: from its headers where they were read, else from
/// what its file says of it, else from its address.
NSString *MVNetworkTypeOf(NSDictionary *e, NSString *_Nullable told, BOOL *_Nullable theirs) {
  if (theirs) *theirs = NO;
  if ([e[@"kind"] isEqual:@"ws"]) return @"WebSocket";
  if ([e[@"kind"] isEqual:@"sse"]) return @"SSE";
  NSString *type = (told ?: [e[@"mime"] description]).lowercaseString;
  if (type.length) {
    type = [type componentsSeparatedByString:@";"].firstObject;
    NSString *sub = [type componentsSeparatedByString:@"/"].lastObject;
    if ([sub hasSuffix:@"json"]) return @"json";
    if ([sub isEqual:@"x-www-form-urlencoded"] || [sub isEqual:@"form-data"]) return MVWord(@"Form");
    if ([sub isEqual:@"plain"]) return MVWord(@"Text");
    if ([sub isEqual:@"event-stream"]) return @"SSE";
    if ([sub isEqual:@"javascript"] || [sub isEqual:@"ecmascript"]) return @"js";
    if ([sub isEqual:@"svg+xml"]) return @"svg";
    if ([sub isEqual:@"jpeg"]) return @"jpg";
    // a playlist by the name its address has, as the row said before its headers came
    if ([sub hasSuffix:@"mpegurl"]) return @"m3u8";
    NSString *word = [sub hasPrefix:@"x-"] ? [sub substringFromIndex:2] : sub;
    if (theirs) *theirs = ![knownKinds() containsObject:word];
    return word;
  }
  NSString *extension = [NSURL URLWithString:MVNetworkPlain(e[@"url"])].pathExtension.lowercaseString;
  if ([extension isEqual:@"jpeg"]) return @"jpg";
  if ([extension isEqual:@"txt"]) return MVWord(@"Text");
  return [knownKinds() containsObject:extension] ? extension : @"";
}
