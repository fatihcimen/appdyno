// What NetProbe.m does for a rule's `hold`, read into it alone: a request before it goes, or its answer once it has all
// come, written to the capture's held/ folder and held until the server writes how it goes on, its time passes, or the
// app or the capture goes. The same files, lines and words as appdyno's proxy holds one with
// (packages/core/src/network-held.ts, packages/ops/src/proxy/hold.ts). After NetProbeParts.h and NetProbeProtocol.h.
#import <Foundation/Foundation.h>

/// The longest body whose text a hold gives: past it, the body goes as it was and cannot be changed.
static const NSUInteger kHeldCap = 4 * 1024 * 1024;
/// How often a held request looks for its way on.
static const double kHeldLook = 0.1;
/// The longest a request is held from when its hold began, in ms, however often a person asks for longer.
static const double kHeldMost = 600000;

static NSString *heldPath(NSString *key, NSString *suffix) {
  return [[folder stringByAppendingPathComponent:@"held"] stringByAppendingPathComponent:[key stringByAppendingString:suffix]];
}

static double nowMs(void) {
  return [[NSDate date] timeIntervalSince1970] * 1000;
}

/// One side of a held request as its file has it: its headers, its body's size, and its text where a hold gives it.
static NSDictionary *heldSide(NSDictionary *headers, NSData *body, NSDictionary *more) {
  NSMutableDictionary *side = [more mutableCopy];
  side[@"headers"] = headers ?: @{};
  side[@"size"] = @(body.length);
  NSString *type = nil;
  for (NSString *name in headers)
    if ([name caseInsensitiveCompare:@"Content-Type"] == NSOrderedSame) type = headers[name];
  NSString *text = body.length && body.length <= kHeldCap && isText(type) ? [[NSString alloc] initWithData:body encoding:NSUTF8StringEncoding] : nil;
  if (text) side[@"body"] = text;
  return side;
}

/// How the held request of `key` goes on, as the server wrote it: taken once, or nil.
static NSDictionary *takeGo(NSString *key) {
  NSString *path = heldPath(key, @".go.json");
  NSData *data = [NSData dataWithContentsOfFile:path];
  NSDictionary *go = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
  if (![go isKindOfClass:NSDictionary.class]) return nil;
  [NSFileManager.defaultManager removeItemAtPath:path error:nil];
  return go;
}

/// Writes the held request's file whole, beside and then into place, for this user alone: read whole or not at all.
static BOOL writeHeld(NSString *key, NSDictionary *held) {
  NSString *beside = heldPath(key, @".json.new");
  NSData *json = [NSJSONSerialization dataWithJSONObject:held options:0 error:nil];
  return json && [NSFileManager.defaultManager createFileAtPath:beside contents:json attributes:@{NSFilePosixPermissions: @0600}] && rename(beside.fileSystemRepresentation, heldPath(key, @".json").fileSystemRepresentation) == 0;
}

/// Held longer, as the server asks in `key`.longer.json: its new time in its file and in a line as its first, never past
/// the longest from when it began; taken once that is said. `until` as it is now, or as it is held to.
static CFAbsoluteTime takeLonger(int number, NSString *key, CFAbsoluteTime until) {
  NSString *path = heldPath(key, @".longer.json");
  NSData *data = [NSData dataWithContentsOfFile:path];
  NSDictionary *asked = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
  if (!data) return until;
  NSData *was = [NSData dataWithContentsOfFile:heldPath(key, @".json")];
  NSMutableDictionary *held = was ? [[NSJSONSerialization JSONObjectWithData:was options:0 error:nil] mutableCopy] : nil;
  double to = [asked isKindOfClass:NSDictionary.class] && [held isKindOfClass:NSDictionary.class] ? MIN([asked[@"until"] doubleValue], [held[@"at"] doubleValue] + kHeldMost) : 0;
  if (to > [held[@"until"] doubleValue]) {
    held[@"until"] = @(to);
    writeHeld(key, held);
    writeEntry(@{@"hold": @(number),
                 @"at": @(nowMs()),
                 @"phase": held[@"phase"] ?: @"request",
                 @"until": @(to),
                 @"key": key,
                 @"rule": held[@"rule"] ?: @""});
    until = CFAbsoluteTimeGetCurrent() + (to - nowMs()) / 1000;
  }
  [NSFileManager.defaultManager removeItemAtPath:path error:nil];
  return until;
}

/// Looks for the way on of the held request of `key` until it comes, `until` passes or `gone` says why it ends; then its
/// line in the log, and `then` with how it goes on, nil for as it was.
static void lookHeld(int number, NSString *key, double seconds, CFAbsoluteTime until, NSString * (^gone)(void), void (^then)(NSDictionary *go)) {
  CFAbsoluteTime later = takeLonger(number, key, until);
  seconds += later - until;
  until = later;
  NSDictionary *go = takeGo(key);
  NSString *why = go ? nil : gone();
  if (!go && !why && CFAbsoluteTimeGetCurrent() < until) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kHeldLook * NSEC_PER_SEC)), paced, ^{
      lookHeld(number, key, seconds, until, gone, then);
    });
    return;
  }
  [NSFileManager.defaultManager removeItemAtPath:heldPath(key, @".json") error:nil];
  // what the server wrote as it was let go at its time goes all the same
  go = go ?: takeGo(key);
  NSString *said = go[@"said"] ?: why ?
                                      : [NSString stringWithFormat:@"let go as it was after %.0f s: no one let it go", seconds];
  writeEntry(@{@"hold": @(number),
               @"at": @(nowMs()),
               @"let": said});
  then(go);
}

/// Holds the request of `number` as its rule says, its file holding `record`'s request and answer: `then` on the paced
/// queue, with how it goes on.
static void holdThen(int number, NSDictionary *rule, NSDictionary *record, NSString * (^gone)(void), void (^then)(NSDictionary *go)) {
  NSString *key = [NSString stringWithFormat:@"%d-%d", getpid(), number];
  double at = nowMs(), ms = [rule[@"hold"][@"ms"] doubleValue];
  NSMutableDictionary *held = [record mutableCopy];
  [held addEntriesFromDictionary:@{@"key": key,
                                   @"n": @(number),
                                   @"at": @(at),
                                   @"until": @(at + ms),
                                   @"phase": rule[@"hold"][@"at"] ?: @"request",
                                   @"rule": rule[@"id"] ?: @""}];
  NSFileManager *files = NSFileManager.defaultManager;
  [files createDirectoryAtPath:[folder stringByAppendingPathComponent:@"held"] withIntermediateDirectories:YES attributes:@{NSFilePosixPermissions: @0700} error:nil];
  if (!writeHeld(key, held)) {
    writeEntry(@{@"hold": @(number),
                 @"at": @(at),
                 @"let": @"not held: the capture stopped"});
    then(nil);
    return;
  }
  writeEntry(@{@"hold": @(number),
               @"at": @(at),
               @"phase": held[@"phase"],
               @"until": @(at + ms),
               @"key": key,
               @"rule": held[@"rule"]});
  lookHeld(number, key, ms / 1000, CFAbsoluteTimeGetCurrent() + ms / 1000, ^NSString * { return gone() ?: (controlNow() ? nil : @"let go as it was: the capture stopped"); }, then);
}

/// The answer as a way on gives it: its status, and its headers whole where it gives them; with `body`, that body's
/// length and no encoding, as the body the app is given is the one the session already decoded.
static NSHTTPURLResponse *heldResponse(NSHTTPURLResponse *answer, NSDictionary *go, NSData *body) {
  NSMutableDictionary *headers = [go[@"headers"] isKindOfClass:NSDictionary.class] ? [go[@"headers"] mutableCopy] : ([answer.allHeaderFields mutableCopy] ?: [NSMutableDictionary dictionary]);
  setHeaders(headers, @{@"Content-Length": @(body.length).stringValue});
  for (NSString *had in headers.allKeys)
    if ([had caseInsensitiveCompare:@"Content-Encoding"] == NSOrderedSame) [headers removeObjectForKey:had];
  NSInteger status = go[@"status"] ? [go[@"status"] integerValue] : answer.statusCode;
  return [[NSHTTPURLResponse alloc] initWithURL:answer.URL statusCode:status HTTPVersion:@"HTTP/1.1" headerFields:headers];
}

@interface AppdynoNetProtocol (Hold)
- (void)holdRequest:(NSMutableURLRequest *)inner then:(void (^)(NSString *fail))then;
- (BOOL)holdsAnswer;
- (void)holdAnswer;
@end

@implementation AppdynoNetProtocol (Hold)

/// Why a held request ends before it is let go: the app gave up on it.
- (NSString * (^)(void))heldGone {
  return ^NSString * {
    return self.stopped ? @"the app gave up on it while it was held" : nil;
  };
}

/// Holds the request before it goes: `then` once it goes on, `inner` changed as it was let go, with the word it fails
/// by where it was failed.
- (void)holdRequest:(NSMutableURLRequest *)inner then:(void (^)(NSString *fail))then {
  NSDictionary *side = heldSide(inner.allHTTPHeaderFields, inner.HTTPBody, @{@"method": inner.HTTPMethod ?: @"GET", @"url": inner.URL.absoluteString ?: @""});
  holdThen(self.number, self.rule, @{@"request": side}, [self heldGone], ^(NSDictionary *go) {
    if (go[@"method"]) inner.HTTPMethod = go[@"method"];
    if (go[@"url"]) inner.URL = [NSURL URLWithString:go[@"url"]] ?: inner.URL;
    if ([go[@"headers"] isKindOfClass:NSDictionary.class]) {
      for (NSString *name in inner.allHTTPHeaderFields.allKeys) [inner setValue:nil forHTTPHeaderField:name];
      for (NSString *name in go[@"headers"]) [inner setValue:go[@"headers"][name] forHTTPHeaderField:name];
    }
    if ([go[@"body"] isKindOfClass:NSString.class]) {
      inner.HTTPBody = [go[@"body"] dataUsingEncoding:NSUTF8StringEncoding];
      [inner setValue:@(inner.HTTPBody.length).stringValue forHTTPHeaderField:@"Content-Length"];
      self.sent = inner.HTTPBody;
      self.sentSize = (int64_t)inner.HTTPBody.length;
    }
    if (go[@"method"] || go[@"url"] || go[@"headers"]) self.asSent = inner;
    self.failedByHold = go[@"fail"] != nil;
    then(go[@"fail"]);
  });
}

- (BOOL)holdsAnswer {
  return [self.rule[@"hold"][@"at"] isEqual:@"answer"];
}

/// Holds the answer, which has all come: then tells it to the app as it was let go, changed, or fails it.
- (void)holdAnswer {
  NSData *body = self.holding;
  self.holding = nil;
  NSDictionary *record = @{
    @"request": heldSide(self.request.allHTTPHeaderFields, self.sent, @{@"method": self.request.HTTPMethod ?: @"GET", @"url": self.request.URL.absoluteString ?: @""}),
    @"answer": heldSide(self.answer.allHeaderFields, body, @{@"status": @(self.answer.statusCode)}),
  };
  holdThen(self.number, self.rule, record, [self heldGone], ^(NSDictionary *go) {
    // one the app gave up has its line from then
    if (self.stopped) return;
    NSString *fail = go[@"fail"];
    self.failedByHold = fail != nil;
    BOOL later = [fail isEqual:@"stall"] || [fail isEqual:@"cut"];
    if (fail && !later) {
      NSError *error = [NSError errorWithDomain:NSURLErrorDomain code:failCode(fail) userInfo:@{NSURLErrorFailingURLErrorKey: self.request.URL}];
      [self pace:0
            then:^{
              [self finish:error];
            }];
      return;
    }
    NSData *given = [go[@"body"] isKindOfClass:NSString.class] ? [go[@"body"] dataUsingEncoding:NSUTF8StringEncoding] : body;
    self.failing = fail;
    self.answer = heldResponse(self.answer, go, given);
    [self tellAnswer:self.answer];
    if (given.length) [self loaded:given];
    // a cut ends from what it let through, a stall once the app gives up
    if (!later)
      [self pace:0
            then:^{
              [self finish:nil];
            }];
  });
}

@end
