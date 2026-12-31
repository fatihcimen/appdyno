// NetProbe: injected into an app on a simulator (DYLD_INSERT_LIBRARIES), works in the folder APPDYNO_NET_DIR names.
// It writes a JSON line per finished request to log.jsonl there, after one for the process it is in, and reads
// control.json again whenever that file changes: whether to keep headers and bodies (bodies/<pid>-<n>.json), the
// rules that answer, fail, delay, change or send elsewhere a request, and how slow the network is. Once control.json is
// gone the probe does nothing more in this process. An NSURLProtocol sees what the URL loading system loads in the
// app's process: not background sessions (their requests run in another process), not WKWebView (nor that: it goes
// through appdyno's proxy beside the probe where the server runs one), not Network.framework (below it). A request has a
// line when it starts and one when it ends, by one number, so that one still under way shows, and what it cannot see has
// a line as the app makes it. Its parts are in NetProbeParts.h, a request's bodies in NetProbeBodies.h, what a rule
// changes of a real answer in NetProbeChange.h, a web view's way through appdyno's proxy beside it in NetProbeRoute.h, a
// WebSocket task's, which no protocol carries, in NetProbeSockets.h, what each request holds in NetProbeProtocol.h, and
// what a rule's hold does in NetProbeHold.h.
#import <Foundation/Foundation.h>
#import <objc/runtime.h>

#import "NetProbeChange.h"
#import "NetProbeParts.h"

// these write by its folder: after it
#import "NetProbeBodies.h"
#import "NetProbeRoute.h"
#import "NetProbeSockets.h"

#import "NetProbeProtocol.h"

// a hold works on the protocol's requests: after it
#import "NetProbeHold.h"

@implementation AppdynoNetProtocol

+ (BOOL)canInitWithRequest:(NSURLRequest *)request {
  if (inert) return NO;
  NSString *scheme = request.URL.scheme.lowercaseString;
  if (![scheme isEqualToString:@"http"] && ![scheme isEqualToString:@"https"]) return NO;
  return [NSURLProtocol propertyForKey:kHandled inRequest:request] == nil;
}

/// A WebSocket task asks for its upgrade as a request, and one taken here ends at the answer that upgrades it: the
/// socket never opens. It is left to the system, and listed with its messages by NetProbeSockets.h.
+ (BOOL)canInitWithTask:(NSURLSessionTask *)task {
  if ([task isKindOfClass:NSURLSessionWebSocketTask.class]) return NO;
  return [self canInitWithRequest:task.currentRequest];
}

+ (NSURLRequest *)canonicalRequestForRequest:(NSURLRequest *)request {
  return request;
}

/// Runs `step` once what came before it has reached the app and `bytes` more have passed the link down.
- (void)pace:(NSUInteger)bytes then:(void (^)(void))step {
  CFAbsoluteTime now = CFAbsoluteTimeGetCurrent();
  self.due = MAX(linkPassed(0, self.down, bytes), self.due);
  @synchronized(self) {
    [self.waiting addObject:@[@(self.due), [step copy]]];
  }
  void (^tell)(void) = ^{
    [self performSelector:@selector(tellDue) onThread:self.loader withObject:nil waitUntilDone:NO modes:self.modes];
  };
  if (self.due <= now) tell();
  else dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)((self.due - now) * NSEC_PER_SEC)), paced, tell);
}

/// On the loader's own thread, each step whose time has come, in the order they were given: two timers of nearly
/// one moment fire in either order, and an end told before its body left the app with none.
- (void)tellDue {
  for (;;) {
    NSArray *next;
    @synchronized(self) {
      next = self.waiting.firstObject;
      if (!next || [next[0] doubleValue] > CFAbsoluteTimeGetCurrent()) return;
      [self.waiting removeObjectAtIndex:0];
    }
    if (!self.stopped) ((void (^)(void))next[1])();
  }
}

- (void)startLoading {
  self.started = CFAbsoluteTimeGetCurrent();
  self.loader = NSThread.currentThread;
  self.waiting = [NSMutableArray array];
  NSRunLoopMode mode = NSRunLoop.currentRunLoop.currentMode;
  self.modes = mode && ![mode isEqual:NSDefaultRunLoopMode] ? @[NSDefaultRunLoopMode, mode] : @[NSDefaultRunLoopMode];
  NSDictionary *now = controlNow();
  seeWebViews();
  @synchronized(lock) {
    self.number = ++requestCount;
  }
  // said as it starts: one that hangs, or a stream that stays open, is in the log before it ends
  if (now) writeEntry(@{@"begin": @(self.number), @"at": @([[NSDate date] timeIntervalSince1970] * 1000), @"method": self.request.HTTPMethod ?: @"GET", @"url": self.request.URL.absoluteString ?: @""});
  // a request that asks for a stream of events is one from its start: the session tells its answer only with its first
  // bytes, which a stream may send long after
  NSString *accepts = [self.request valueForHTTPHeaderField:@"Accept"];
  if (now && accepts && [accepts rangeOfString:@"text/event-stream" options:NSCaseInsensitiveSearch].location != NSNotFound) writeEntry(@{@"stream": @(self.number), @"at": @(nowMs())});
  NSDictionary *slow = [now[@"throttle"] isKindOfClass:NSDictionary.class] ? now[@"throttle"] : nil;
  self.keeps = [now[@"bodies"] boolValue];
  self.down = [slow[@"down"] doubleValue];
  NSMutableURLRequest *inner = [self.request mutableCopy];
  [NSURLProtocol setProperty:@YES forKey:kHandled inRequest:inner];
  NSUInteger length = (NSUInteger)MAX(0, [[inner valueForHTTPHeaderField:@"Content-Length"] integerValue]);
  // an upload by a stream is read, to be kept or for a rule that asks what it holds, only where it says it is no longer
  // than what is kept: a longer one, or one of no stated length, goes on as it came, untouched, only its size known
  if ((self.keeps || rulesReadBody) && inner.HTTPBodyStream && length > 0 && length <= kLongCap) inner.HTTPBody = drained(inner.HTTPBodyStream);
  self.sent = inner.HTTPBody;
  NSString *unasked = nil;
  BOOL unread = NO;
  NSData *text = rulesReadBody ? readable(inner, self.sent, &unread) : nil;
  self.rule = now ? ruleFor(inner, text, unread, &unasked) : nil;
  self.unasked = unasked;
  self.change = [self.rule[@"set"] isKindOfClass:NSDictionary.class] ? self.rule[@"set"] : nil;
  NSDictionary *asked = [self.change[@"request"] isKindOfClass:NSDictionary.class] ? self.change[@"request"] : @{};
  for (NSString *name in asked) [inner setValue:asked[name] forHTTPHeaderField:name];
  NSUInteger up = inner.HTTPBody.length ?: length;
  self.sentSize = (int64_t)up;
  NSArray<NSNumber *> *latency = slow[@"delayMs"];
  double wait = [self.rule[@"delayMs"] doubleValue] / 1000;
  if (latency.count == 2) wait += (latency[0].doubleValue + arc4random_uniform((uint32_t)(latency[1].doubleValue - latency[0].doubleValue) + 1)) / 1000;
  wait += linkPassed(1, [slow[@"up"] doubleValue], up) - CFAbsoluteTimeGetCurrent();
  BOOL lost = [slow[@"loss"] doubleValue] > 0 && arc4random_uniform(10000) < [slow[@"loss"] doubleValue] * 100;
  // with unmatched as fail, what no rule takes goes nowhere: as with no network
  BOOL unruled = now && !self.rule && [now[@"unmatched"] isEqual:@"fail"];
  __block NSString *fail = lost ? @"reset" : unruled ? @"offline"
                                                     : self.rule[@"fail"];
  NSString *held = self.rule[@"hold"] ? @"held" : nil;
  // a stall or a cut is of the server's answer: the request goes to it first
  if ([fail isEqual:@"stall"] || [fail isEqual:@"cut"]) self.failing = fail;
  void (^go)(void) = ^{
    if (self.stopped) return;
    if (fail && !self.failing) {
      self.how = lost ? @"lost" : unruled ? @"unmatched"
                              : held      ?
                                          : @"failed";
      [self finish:[NSError errorWithDomain:NSURLErrorDomain code:failCode(fail) userInfo:@{NSURLErrorFailingURLErrorKey: self.request.URL}]];
    } else if (self.rule[@"status"]) [self answerByRule];
    else {
      NSDictionary *to = self.rule[@"to"];
      if (to) {
        NSURLComponents *parts = [NSURLComponents componentsWithURL:inner.URL resolvingAgainstBaseURL:NO];
        parts.host = to[@"host"];
        parts.port = to[@"port"];
        if (to[@"scheme"]) parts.scheme = to[@"scheme"];
        inner.URL = parts.URL;
        self.how = @"sent";
      } else if (self.rule) self.how = held ?: self.failing ? @"failed"
                                           : self.change    ? @"changed"
                                                            : @"delayed";
      self.task = [router.session dataTaskWithRequest:inner];
      @synchronized(router) {
        router.owners[@(self.task.taskIdentifier)] = self;
      }
      [self.task resume];
    }
  };
  // a hold's: it goes on as it was let go, changed in `inner`, or failed as it was told
  void (^start)(void) = ![self.rule[@"hold"][@"at"] isEqual:@"request"] ? go : ^{
    if (self.stopped) return;
    [self holdRequest:inner
                 then:^(NSString *word) {
                   if (word) fail = word;
                   if ([word isEqual:@"stall"] || [word isEqual:@"cut"]) self.failing = word;
                   go();
                 }];
  };
  // never from inside this call, which the loader has not returned from
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(MAX(wait, 0) * NSEC_PER_SEC)), paced, start);
}

/// The rule's own answer: its status, headers and body, the body from its file as that reads now.
- (void)answerByRule {
  self.how = @"mocked";
  NSString *file = self.rule[@"bodyFile"];
  NSData *body = file ? [NSData dataWithContentsOfFile:file] : [self.rule[@"body"] dataUsingEncoding:NSUTF8StringEncoding];
  NSMutableDictionary *headers = [self.rule[@"headers"] mutableCopy] ?: [NSMutableDictionary dictionary];
  headers[@"Content-Length"] = @(body.length).stringValue;
  NSHTTPURLResponse *response = [[NSHTTPURLResponse alloc] initWithURL:self.request.URL statusCode:[self.rule[@"status"] integerValue] HTTPVersion:@"HTTP/1.1" headerFields:headers];
  [self received:response];
  if (body.length) [self loaded:body];
  [self pace:0
        then:^{
          [self finish:file && !body ? [NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorFileDoesNotExist userInfo:@{NSLocalizedDescriptionKey: [@"the rule's file is not there: " stringByAppendingString:file]}] : nil];
        }];
}

- (void)received:(NSURLResponse *)response {
  self.answer = [response isKindOfClass:NSHTTPURLResponse.class] ? (NSHTTPURLResponse *)response : nil;
  self.served = self.answer.statusCode;
  if (self.keeps && isKept([self.answer valueForHTTPHeaderField:@"Content-Type"])) self.kept = [NSMutableData data];
  // a stream of events, each read as it comes, as the session hands it over opened
  NSString *type = [self.answer valueForHTTPHeaderField:@"Content-Type"] ?: @"";
  if ([type rangeOfString:@"text/event-stream" options:NSAnchoredSearch | NSCaseInsensitiveSearch].location == 0) {
    self.events = [NSMutableData data];
    // a stream from its headers on, before its first event: no action waits for it to end
    writeEntry(@{@"stream": @(self.number), @"at": @(nowMs())});
  }
  if (self.holdsAnswer && self.answer) {
    // held until it has all come, where it can be held at all
    NSString *why = self.events ? @"not held: a stream of events is not held" : response.expectedContentLength > (long long)kHeldCap ? @"not held: its body is over 4 MB"
                                                                                                                                     : nil;
    if (!why) return (void)(self.holding = [NSMutableData data]);
    writeEntry(@{@"hold": @(self.number), @"at": @(nowMs()), @"let": why});
  }
  if (self.change && self.answer) {
    // values to set in its body: it is held until it is whole, where it can be changed at all
    BOOL fields = [self.change[@"fields"] count] > 0;
    if (fields && self.events) self.unset = @"a stream of events is not changed";
    else if (fields && response.expectedContentLength > (long long)kChangeCap) self.unset = @"its body is over 4 MB";
    else if (fields) {
      self.holding = [NSMutableData data];
      return;
    }
    response = self.answer = changedResponse(self.answer, self.change, nil);
  }
  [self tellAnswer:response];
}

/// The answer told to the app, once what came before it has; a stall's held from there.
- (void)tellAnswer:(NSURLResponse *)response {
  [self pace:0
        then:^{
          [self.client URLProtocol:self didReceiveResponse:response cacheStoragePolicy:NSURLCacheStorageNotAllowed];
        }];
  // half of what it says it holds, or where it says nothing its first part
  self.left = response.expectedContentLength > 1 ? response.expectedContentLength / 2 : -1;
  if ([self.failing isEqual:@"stall"]) {
    // its headers, then nothing more until the app gives up: at the latest when a proxy's would have
    [self endWith:NSURLErrorTimedOut saying:@"its headers, then nothing until the app gave up"];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kHoldSeconds * NSEC_PER_SEC)), paced, ^{
      [self pace:0
            then:^{
              [self finish:self.ending];
            }];
    });
  }
}

/// The probe ends it from here on, with the error it says as the proxy says it: its task, which would end it, goes.
- (void)endWith:(NSInteger)code saying:(NSString *)why {
  self.ending = [NSError errorWithDomain:NSURLErrorDomain code:code userInfo:@{NSLocalizedDescriptionKey: why, NSURLErrorFailingURLErrorKey: self.request.URL}];
  [self.task cancel];
}

/// A held answer told to the app, changed: where it came whole, with its body's values set, else its body as it came.
- (void)releaseHeld:(BOOL)whole {
  NSData *body = self.holding;
  self.holding = nil;
  NSString *why = nil;
  NSData *made = whole ? bodySet(body, self.change[@"fields"], &why) : nil;
  if (why) self.unset = why;
  self.answer = changedResponse(self.answer, self.change, made);
  [self tellAnswer:self.answer];
  if ((made ?: body).length) [self loaded:made ?: body];
}

- (void)loaded:(NSData *)data {
  // what comes after the probe ended it is not the app's
  if (self.ending) return;
  if (self.holding && self.holding.length + data.length <= kChangeCap) {
    [self.holding appendData:data];
    return;
  }
  // one that states no length and grows past the cap goes on as it came
  if (self.holding) {
    if (self.holdsAnswer) writeEntry(@{@"hold": @(self.number), @"at": @(nowMs()), @"let": @"not held: its body is over 4 MB"});
    else self.unset = @"its body is over 4 MB";
    [self releaseHeld:NO];
  }
  BOOL cut = [self.failing isEqual:@"cut"] && (self.left < 0 || (int64_t)data.length >= self.left);
  if (cut && self.left >= 0) data = [data subdataWithRange:NSMakeRange(0, (NSUInteger)self.left)];
  if ([self.failing isEqual:@"cut"]) self.left -= data.length;
  if (cut) [self endWith:NSURLErrorNetworkConnectionLost saying:@"its body cut half way, then the connection closed"];
  self.received += data.length;
  if (self.events) {
    [self.events appendData:data];
    eventsIn(self.events, ^(NSString *event, NSData *text, NSUInteger bytes) {
      writeMessage(self.number, @"in", @"event", bytes, text, event, self.keeps);
    });
  }
  if (self.kept.length < kLongCap) [self.kept appendData:[data subdataWithRange:NSMakeRange(0, MIN(data.length, kLongCap - self.kept.length))]];
  [self pace:data.length
        then:^{
          [self.client URLProtocol:self didLoadData:data];
        }];
  if (cut)
    [self pace:0
          then:^{
            [self finish:self.ending];
          }];
}

/// The request's line in the log, its headers and bodies beside it where they are kept, and its end told to the app.
- (void)finish:(NSError *)error {
  @synchronized(self) {
    if (self.ended) return;
    self.ended = YES;
  }
  // as it was sent: a hold may have let it go edited
  NSURLRequest *sent = self.asSent ?: self.request;
  NSMutableDictionary *entry = [@{
    @"at": @([[NSDate date] timeIntervalSince1970] * 1000),
    @"method": sent.HTTPMethod ?: @"GET",
    @"url": sent.URL.absoluteString ?: @"",
    @"status": @(self.answer.statusCode),
    @"ms": @((CFAbsoluteTimeGetCurrent() - self.started) * 1000),
    @"bytes": @(self.received),
    @"n": @(self.number),
  } mutableCopy];
  if (self.timings) entry[@"timings"] = self.timings;
  if (error) {
    entry[@"error"] = error.localizedDescription;
    entry[@"code"] = @(error.code);
  }
  if (self.how) entry[@"how"] = self.how;
  // the status or the failure a rule or a person gave it is not the server's
  BOOL given = error ? self.failedByHold : self.answer.statusCode != self.served;
  if (given && [@[@"changed", @"held"] containsObject:self.how ?: @""]) entry[@"made"] = @YES;
  if (self.unset) entry[@"unset"] = self.unset;
  if (self.unasked) entry[@"unasked"] = self.unasked;
  if (self.rule[@"id"]) entry[@"rule"] = self.rule[@"id"];
  if ([self.how isEqual:@"sent"]) entry[@"to"] = self.task.originalRequest.URL.host ?: @"";
  if (self.keeps && logFd >= 0) {
    NSMutableDictionary *detail = [NSMutableDictionary dictionary];
    detail[@"requestHeaders"] = sent.allHTTPHeaderFields ?: @{};
    detail[@"responseHeaders"] = self.answer.allHeaderFields ?: @{};
    keepSent(detail, self.sent, self.sentSize, self.request);
    keepBody(detail, @"response", openedAnswer(self.kept, self.answer), self.received, [self.answer valueForHTTPHeaderField:@"Content-Type"]);
    entry[@"detail"] = keepDetail(detail);
  }
  writeEntry(entry);
  // one the app gave up is in the log, and the app hears no more of it
  if (self.stopped) return;
  if (error) [self.client URLProtocol:self didFailWithError:error];
  else [self.client URLProtocolDidFinishLoading:self];
}

- (void)stopLoading {
  self.stopped = YES;
  // one the probe ended has its line as that end: a stall's is the app giving up on it
  if (self.ending) [self finish:self.ending];
  if (self.task && self.task.state != NSURLSessionTaskStateCompleted) [self.task cancel];
  // given up while it waited for a rule or the throttle, while a rule's answer was on its way, or with its whole answer
  // held or paced: no task ends it then, and without its last line it would stand as in flight as long as the app runs
  else [self finish:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorCancelled userInfo:nil]];
}

@end

@implementation AppdynoNetRouter

- (AppdynoNetProtocol *)ownerOf:(NSURLSessionTask *)task {
  @synchronized(self) {
    return self.owners[@(task.taskIdentifier)];
  }
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task didReceiveResponse:(NSURLResponse *)response completionHandler:(void (^)(NSURLSessionResponseDisposition))completion {
  [[self ownerOf:task] received:response];
  completion(NSURLSessionResponseAllow);
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task didReceiveData:(NSData *)data {
  [[self ownerOf:task] loaded:data];
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request completionHandler:(void (^)(NSURLRequest *))completion {
  AppdynoNetProtocol *owner = [self ownerOf:task];
  NSMutableURLRequest *next = [request mutableCopy];
  [NSURLProtocol removePropertyForKey:kHandled inRequest:next];
  [owner.client URLProtocol:owner wasRedirectedToRequest:next redirectResponse:response];
  completion(nil);
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didFinishCollectingMetrics:(NSURLSessionTaskMetrics *)metrics {
  [self ownerOf:task].timings = timingsOf(metrics.transactionMetrics.lastObject);
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
  AppdynoNetProtocol *owner = [self ownerOf:task];
  @synchronized(self) {
    [self.owners removeObjectForKey:@(task.taskIdentifier)];
  }
  // one the probe ended has its end from the probe
  if (owner.ending) return;
  // a held answer, whole now, is held for a person or changed, and told; one that failed on its way is not
  if (owner.holding && !error && owner.holdsAnswer) return [owner holdAnswer];
  if (owner.holding && !error) [owner releaseHeld:YES];
  // one the app gave up is told nothing, and is in the log all the same
  if (owner.stopped) [owner finish:error];
  else
    [owner pace:0
           then:^{
             [owner finish:error];
           }];
}

@end

/// A session made from a configuration has its own list of protocols: ours goes first in each.
static void addToConfiguration(SEL selector) {
  Method m = class_getClassMethod(NSURLSessionConfiguration.class, selector);
  if (!m) return;
  typedef NSURLSessionConfiguration *(*Getter)(id, SEL);
  Getter original = (Getter)method_getImplementation(m);
  id replacement = ^NSURLSessionConfiguration *(id self) {
    NSURLSessionConfiguration *config = original(self, selector);
    NSMutableArray *classes = [config.protocolClasses mutableCopy] ?: [NSMutableArray array];
    if (![classes containsObject:AppdynoNetProtocol.class]) [classes insertObject:AppdynoNetProtocol.class atIndex:0];
    config.protocolClasses = classes;
    return config;
  };
  method_setImplementation(m, imp_implementationWithBlock(replacement));
}

__attribute__((constructor)) static void start(void) {
  const char *path = getenv("APPDYNO_NET_DIR");
  if (!path) return;
  folder = @(path);
  lock = [NSObject new];
  paced = dispatch_queue_create("dev.appdyno.netprobe", DISPATCH_QUEUE_SERIAL);
  logFd = open([folder stringByAppendingPathComponent:@"log.jsonl"].fileSystemRepresentation, O_WRONLY | O_CREAT | O_APPEND, 0600);
  // the process the lines after it come from: one started elsewhere has no probe in it
  writeEntry(@{
    @"loaded": NSBundle.mainBundle.bundleIdentifier ?: @"?",
    @"pid": @(getpid()),
    @"t": @([[NSDate date] timeIntervalSince1970] * 1000),
  });
  // one session for all of them keeps its connections, and the app's own cookies, cache and credentials; taken
  // before the configurations get the probe, so that what it sends does not come back to it
  NSURLSessionConfiguration *config = [NSURLSessionConfiguration defaultSessionConfiguration];
  config.protocolClasses = @[];
  router = [AppdynoNetRouter new];
  router.owners = [NSMutableDictionary dictionary];
  router.session = [NSURLSession sessionWithConfiguration:config delegate:router delegateQueue:nil];
  [NSURLProtocol registerClass:AppdynoNetProtocol.class];
  addToConfiguration(@selector(defaultSessionConfiguration));
  addToConfiguration(@selector(ephemeralSessionConfiguration));
  routeStart();
  watchUnseen();
  watchSockets(router.session);
}
