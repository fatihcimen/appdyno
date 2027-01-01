// One request of the Network pane whole, from the parts the parent gives: what the list says of it, what the session
// measured, and its headers and bodies where the capture kept them. The names of the parts are the window's own, in the
// Mac's language; what the app and the server sent stands as it was sent.
#import "Network.h"
#import "NetworkCard.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

NSString *MVNetworkTook(double ms) {
  if (ms < 1000) return [NSString stringWithFormat:@"%.0f ms", ms];
  if (ms < 10000) return [MVFigure(ms / 1000, 2) stringByAppendingString:MVWord(@" s")];
  if (ms < 60000) return [MVFigure(ms / 1000, 1) stringByAppendingString:MVWord(@" s")];
  return [MVFigure(ms / 60000, 1) stringByAppendingString:MVWord(@" min")];
}

/// Three figures at most: 61 B, 1.2 KB, 200 KB, 3.4 MB.
NSString *MVNetworkSize(double bytes) {
  if (bytes < 1000) return [NSString stringWithFormat:@"%.0f B", bytes];
  double n = bytes < 1e6 ? bytes / 1e3 : bytes / 1e6;
  return [NSString stringWithFormat:@"%@ %@", MVFigure(n, n < 10 ? 1 : 0),
                                    bytes < 1e6 ? @"KB" : @"MB"];
}

/// The phases the session measured, each by its name here and its time, then its key in the session's words, in the
/// order they happen; one it had none of is left out.
NSArray<NSArray *> *MVNetworkPhases(NSDictionary *timings) {
  NSMutableArray<NSArray *> *phases = [NSMutableArray array];
  for (NSArray<NSString *> *one in @[@[@"dns", @"DNS"], @[@"connect", @"Connect"], @[@"tls", @"TLS"], @[@"wait", @"Wait"], @[@"receive", @"Receive"]]) {
    NSNumber *ms = [timings[one[0]] isKindOfClass:NSNumber.class] ? timings[one[0]] : nil;
    if (ms && ms.doubleValue >= 0) [phases addObject:@[MVWord(one[1]), ms, one[0]]];
  }
  return phases;
}

/// What the session says of its connection, beside the phases: a HAR file says nothing of whether it was made anew.
NSString *MVNetworkConnection(NSDictionary *timings) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  if ([timings[@"proto"] isKindOfClass:NSString.class]) [parts addObject:timings[@"proto"]];
  if (timings[@"reused"]) [parts addObject:MVWord([timings[@"reused"] boolValue] ? @"Connection reused" : @"New connection")];
  if ([timings[@"wire"] doubleValue] > 0) [parts addObject:MVFormat(@"%@ on the wire", @[MVNetworkSize([timings[@"wire"] doubleValue])])];
  if ([timings[@"ip"] isKindOfClass:NSString.class]) [parts addObject:timings[@"ip"]];
  return [parts componentsJoinedByString:@" · "];
}

NSArray<NSArray<NSString *> *> *MVNetworkFacts(NSDictionary *timings) {
  NSMutableArray<NSArray<NSString *> *> *facts = [NSMutableArray array];
  NSString *proto = [timings[@"proto"] isKindOfClass:NSString.class] ? timings[@"proto"] : nil;
  // the names a handshake gives the two, by those a person knows
  NSDictionary<NSString *, NSString *> *known = @{@"h2": @"HTTP/2", @"h3": @"HTTP/3"};
  if (proto) [facts addObject:@[MVWord(@"Protocol"), known[proto] ?: proto.uppercaseString]];
  if (timings[@"reused"]) [facts addObject:@[MVWord(@"Connection"), MVWord([timings[@"reused"] boolValue] ? @"Connection reused" : @"New connection")]];
  if ([timings[@"ip"] isKindOfClass:NSString.class]) [facts addObject:@[MVWord(@"Address"), timings[@"ip"]]];
  if ([timings[@"wire"] doubleValue] > 0) [facts addObject:@[MVWord(@"On the wire"), MVNetworkSize([timings[@"wire"] doubleValue])]];
  return facts;
}

/// Where the phases were measured: on in-app capture's own connection, or as a HAR file has them.
NSString *MVNetworkMeasured(NSDictionary *timings) {
  return MVWord([timings[@"har"] boolValue] ? @"As the HAR file has them" : @"Measured on in-app capture's own connection, not the app's");
}

/// Why a request has no headers and bodies to show, where it has none.
NSString *_Nullable MVNetworkNotKept(NSDictionary *detail) {
  if ([detail[@"kept"] boolValue]) return nil;
  return MVWord([detail[@"request"][@"inFlight"] boolValue] ? @"It has not ended. Its headers and bodies are kept when it does." : @"Its headers and bodies were not kept. Start a capture with them kept to read them.");
}

MVNetworkEnd MVNetworkEndOf(NSDictionary *e) {
  if ([@[@"failed", @"unmatched", @"lost"] containsObject:e[@"how"] ?: @""]) return MVNetworkEndByRule;
  if (![e[@"error"] length]) return MVNetworkEndWhole;
  // a status, or some of its bytes, came before it failed: its answer began
  if ([e[@"status"] integerValue] > 0 || [e[@"bytes"] doubleValue] > 0) return MVNetworkEndCut;
  // no server reached only where the transport's own number says it, never by its words: no host found, no connection
  // made, no name looked up, no network, roaming off, no data allowed. Past these, all that is known is what came back
  NSInteger code = [e[@"code"] isKindOfClass:NSNumber.class] ? [e[@"code"] integerValue] : 0;
  return [@[@-1003, @-1004, @-1006, @-1009, @-1018, @-1020] containsObject:@(code)] ? MVNetworkEndUnreached : MVNetworkEndNothing;
}

/// Why there is no body to read, from what of the request is known: how it ended, as the card's head says it, and never
/// that no server was reached beside an answer that was cut.
NSString *MVNetworkBodyNone(NSDictionary *parts, NSDictionary *entry, BOOL answer) {
  double size = [parts[answer ? @"responseBodySize" : @"requestBodySize"] doubleValue];
  MVNetworkEnd end = answer ? MVNetworkEndOf(entry) : MVNetworkEndWhole;
  if (answer && [parts[@"responseCoded"] boolValue]) return MVFormat(@"%@, not text. Show Real Values in More shows its bytes.", @[MVNetworkSize(size)]);
  if (size > 0) return MVNetworkPictureNotKept(parts[answer ? @"responseHeaders" : @"requestHeaders"], size) ?: MVFormat(@"%@, not text or not kept", @[MVNetworkSize(size)]);
  if (end == MVNetworkEndCut) return MVWord(@"Its answer began and was cut off, and none of its body came.");
  if (end == MVNetworkEndUnreached) return MVWord(@"It never reached a server.");
  if (end == MVNetworkEndNothing) return MVWord(@"Nothing came back before it ended.");
  if (end == MVNetworkEndByRule) return MVWord(@"A rule ended it, and nothing came back.");
  if (answer && [entry[@"inFlight"] boolValue]) return MVWord(@"No response yet");
  return MVWord(answer ? @"Nothing came back in its body." : @"It sent no body.");
}

static void addHeaders(NSMutableArray<NSString *> *lines, NSString *title, id headers) {
  [lines addObject:MVWord(title)];
  for (NSDictionary *header in [headers isKindOfClass:NSArray.class] ? headers : @[])
    if ([header isKindOfClass:NSDictionary.class]) [lines addObject:[NSString stringWithFormat:@"  %@: %@", header[@"name"], header[@"value"]]];
}

static void addBody(NSMutableArray<NSString *> *lines, NSString *title, NSDictionary *detail, NSString *key) {
  id text = detail[key], size = detail[[key stringByAppendingString:@"Size"]], part = detail[[key stringByAppendingString:@"Kept"]];
  double bytes = [size isKindOfClass:NSNumber.class] ? [size doubleValue] : [text isKindOfClass:NSString.class] ? [text length]
                                                                                                                : 0;
  if ([text isKindOfClass:NSString.class]) {
    NSString *first = part ? [@", " stringByAppendingString:MVFormat(@"first %@ shown", @[MVNetworkSize([part doubleValue])])] : @"";
    [lines addObject:[NSString stringWithFormat:@"%@ (%@%@)", MVWord(title), MVNetworkSize(bytes), first]];
    [lines addObject:text];
  } else if (bytes > 0) [lines addObject:[NSString stringWithFormat:@"%@: %@", MVWord(title), MVFormat(@"%@, not text or not kept", @[MVNetworkSize(bytes)])]];
}

NSString *MVNetworkDetailText(NSDictionary *detail) {
  NSDictionary *e = [detail[@"request"] isKindOfClass:NSDictionary.class] ? detail[@"request"] : @{};
  NSDictionary *t = [detail[@"timings"] isKindOfClass:NSDictionary.class] ? detail[@"timings"] : nil;
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  [lines addObject:[NSString stringWithFormat:@"#%@ %@ %@", detail[@"id"], e[@"method"] ?: @"GET", e[@"url"] ?: @""]];
  [lines addObject:MVNetworkFigures(e)];
  if ([t[@"cache"] boolValue]) [lines addObject:MVWord(@"From the cache")];
  else if (t) {
    NSMutableArray<NSString *> *phases = [NSMutableArray array];
    for (NSArray *phase in MVNetworkPhases(t)) [phases addObject:[NSString stringWithFormat:@"%@ %@", phase[0], MVNetworkTook([phase[1] doubleValue])]];
    if (phases.count) [lines addObject:[phases componentsJoinedByString:@" · "]];
    [lines addObject:MVNetworkConnection(t)];
    [lines addObject:MVNetworkMeasured(t)];
  }
  NSString *none = MVNetworkNotKept(detail);
  if (none) {
    [lines addObject:none];
    return [lines componentsJoinedByString:@"\n"];
  }
  addHeaders(lines, @"Request headers", detail[@"requestHeaders"]);
  addBody(lines, @"Request body", detail, @"requestBody");
  addHeaders(lines, @"Response headers", detail[@"responseHeaders"]);
  addBody(lines, @"Response body", detail, @"responseBody");
  return [lines componentsJoinedByString:@"\n"];
}
