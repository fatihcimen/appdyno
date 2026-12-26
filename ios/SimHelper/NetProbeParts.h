// What NetProbe.m is made of, read into it alone: where it works, what it is told and its rules, the link it shapes,
// and what it measures of a request.
#import <Foundation/Foundation.h>
#include <fcntl.h>
#import <objc/runtime.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>

static NSString *const kHandled = @"dev.appdyno.netprobe.handled";
/// A body this long or shorter is kept while those of a capture come to less than there.
static const NSUInteger kBodyCap = 64 * 1024;
static const int64_t kCaptureCap = 20 * 1024 * 1024;
/// A longer one is kept to here, as a person reads it whole and a check or a rule asks for a value anywhere in it. The
/// long ones have room of their own, by whether the app sent it, got it or it is a picture: past it a text is kept to
/// `kBodyCap`, and a picture not at all. As much as appdyno's proxy keeps of each.
static const NSUInteger kLongCap = 4 * 1024 * 1024;
enum { kLongSent,
       kLongGot,
       kLongPicture };
static const int64_t kLongRoom[] = {20 * 1024 * 1024, 40 * 1024 * 1024, 40 * 1024 * 1024};
/// A stalled request is held to here at the most, where the app never gives up: as long as appdyno's proxy holds one.
static const double kHoldSeconds = 600;

/// What the app is told of a rule's failure before any answer, as the system says each: no network, no answer in time,
/// no address for the host, a TLS handshake that failed, else the connection lost.
static NSInteger failCode(NSString *fail) {
  NSDictionary<NSString *, NSNumber *> *codes = @{
    @"offline": @(NSURLErrorNotConnectedToInternet),
    @"timeout": @(NSURLErrorTimedOut),
    @"dns": @(NSURLErrorCannotFindHost),
    @"tls": @(NSURLErrorSecureConnectionFailed),
  };
  return codes[fail] ? codes[fail].integerValue : NSURLErrorNetworkConnectionLost;
}

static NSString *folder;
static int logFd = -1;
static BOOL inert;
static NSObject *lock;
static struct timespec controlChanged;
static NSDictionary *control;
static NSArray<NSDictionary *> *rules;
/// A rule asks what a request's body holds: a body that comes by a stream is read before the rules are.
static BOOL rulesReadBody;
/// When the link is next free, down and up: requests in parallel share it.
static CFAbsoluteTime linkFree[2];
static int64_t bodiesKept, picturesKept, longKept[3];
static int detailCount;
static int requestCount;
static dispatch_queue_t paced;

static void writeEntry(NSDictionary *entry) {
  if (logFd < 0) return;
  NSData *json = [NSJSONSerialization dataWithJSONObject:entry options:0 error:nil];
  if (!json) return;
  NSMutableData *line = [json mutableCopy];
  [line appendBytes:"\n" length:1];
  // one write of an O_APPEND file: lines of concurrent requests do not mix
  write(logFd, line.bytes, line.length);
}

static NSRegularExpression *pattern(id source, NSRegularExpressionOptions options) {
  return [source isKindOfClass:NSString.class] ? [NSRegularExpression regularExpressionWithPattern:source options:options error:nil] : nil;
}

/// What control.json says now, read again when it has changed; nil once it is gone, and from then on.
static NSDictionary *controlNow(void) {
  @synchronized(lock) {
    if (inert) return nil;
    struct stat s;
    if (stat([folder stringByAppendingPathComponent:@"control.json"].fileSystemRepresentation, &s) != 0) {
      inert = YES;
      close(logFd);
      logFd = -1;
      control = nil;
      rules = nil;
      return nil;
    }
    if (control && s.st_mtimespec.tv_sec == controlChanged.tv_sec && s.st_mtimespec.tv_nsec == controlChanged.tv_nsec) return control;
    NSData *data = [NSData dataWithContentsOfFile:[folder stringByAppendingPathComponent:@"control.json"]];
    NSDictionary *read = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
    // half written: what held before holds until it reads whole
    if (![read isKindOfClass:NSDictionary.class]) return control ?: @{};
    controlChanged = s.st_mtimespec;
    control = read;
    NSMutableArray *compiled = [NSMutableArray array];
    BOOL reads = NO;
    for (NSDictionary *rule in [read[@"rules"] isKindOfClass:NSArray.class] ? read[@"rules"] : @[]) {
      NSMutableDictionary *one = [rule mutableCopy];
      // a host is the same in any case, and a path is not
      one[@"hostPattern"] = pattern(rule[@"host"], NSRegularExpressionCaseInsensitive);
      one[@"pathPattern"] = pattern(rule[@"path"], 0);
      NSMutableArray *when = [NSMutableArray array];
      for (NSDictionary *header in rule[@"when"]) {
        NSRegularExpression *value = pattern(header[@"value"], 0);
        if (value && header[@"name"]) [when addObject:@[header[@"name"], value]];
      }
      one[@"whenPatterns"] = when;
      // and a request held, whose body a person may change
      if (([rule[@"has"] count] || [rule[@"hold"][@"at"] isEqual:@"request"]) && ![rule[@"off"] boolValue]) reads = YES;
      [compiled addObject:one];
    }
    rules = compiled;
    rulesReadBody = reads;
    return control;
  }
}

static BOOL whole(NSRegularExpression *re, NSString *text) {
  return [re firstMatchInString:text options:0 range:NSMakeRange(0, text.length)] != nil;
}

/// The value at a path of a JSON value as a rule's words name it: a text as it is, a number or a truth as JSON writes it.
static NSString *valueAt(id json, NSArray *path) {
  for (id key in path) {
    if ([key isKindOfClass:NSNumber.class]) json = [json isKindOfClass:NSArray.class] && [key unsignedIntegerValue] < [json count] ? json[[key unsignedIntegerValue]] : nil;
    else json = [json isKindOfClass:NSDictionary.class] ? json[key] : nil;
    if (!json) return nil;
  }
  if ([json isKindOfClass:NSString.class]) return json;
  if (json == (id)kCFBooleanTrue || json == (id)kCFBooleanFalse) return [json boolValue] ? @"true" : @"false";
  if ([json isKindOfClass:NSNumber.class]) return [json stringValue];
  if (json == NSNull.null) return @"null";
  NSData *written = [NSJSONSerialization dataWithJSONObject:json options:0 error:nil];
  return written ? [[NSString alloc] initWithData:written encoding:NSUTF8StringEncoding] : nil;
}

/// Whether a body begins as JSON that has keys, `body-match.ts`'s own rule: one that then does not read as JSON was cut or
/// is broken, and its words are no value of it.
static BOOL beginsAsJson(NSString *text) {
  return [text rangeOfString:@"^\\s*(?:\\{\\s*(?:\"|$)|\\[\\s*(?:[\\[{\"]|$))" options:NSRegularExpressionSearch].location != NSNotFound;
}

/// Whether a body holds all a rule asks of it: the value at a path where the body is JSON, else the words as written.
static BOOL bodyHolds(NSArray<NSDictionary *> *has, NSData *body) {
  if (!has.count) return YES;
  if (!body.length) return NO;
  id json = [NSJSONSerialization JSONObjectWithData:body options:NSJSONReadingFragmentsAllowed error:nil];
  NSString *text = [[NSString alloc] initWithData:body encoding:NSUTF8StringEncoding] ?: @"";
  for (NSDictionary *one in has) {
    NSArray *path = [one[@"path"] isKindOfClass:NSArray.class] ? one[@"path"] : nil;
    if (path && json) {
      if (![valueAt(json, path) isEqual:one[@"equals"]]) return NO;
    } else if ((path && beginsAsJson(text)) || ![one[@"text"] isKindOfClass:NSString.class] || [text rangeOfString:one[@"text"]].location == NSNotFound) return NO;
  }
  return YES;
}

/// Whether a rule that runs out has a use left, and with `use` one of them taken. Counted in the capture's folder from
/// when the rule was set, a byte for each: the app may start anew, or be more than one process, and the count goes on.
static BOOL hasUse(NSDictionary *rule, BOOL use) {
  if (!rule[@"times"]) return YES;
  NSString *name = [NSString stringWithFormat:@"uses-%@-%@", rule[@"id"] ?: @"", rule[@"since"] ?: @0];
  int fd = open([folder stringByAppendingPathComponent:name].fileSystemRepresentation, O_RDWR | O_CREAT | O_APPEND, 0600);
  if (fd < 0) return NO;
  flock(fd, LOCK_EX);
  BOOL left = lseek(fd, 0, SEEK_END) < [rule[@"times"] integerValue];
  if (left && use) left = write(fd, "1", 1) == 1;
  // its lock goes with it
  close(fd);
  return left;
}

/// The first rule that takes this request, with what its body holds, and one use of it counted. `unasked`: the rule whose
/// turn came before it and that asks what the body holds, where that is `unread`.
static NSDictionary *ruleFor(NSURLRequest *request, NSData *text, BOOL unread, NSString **unasked) {
  NSURL *url = request.URL;
  NSString *host = url.host.lowercaseString ?: @"";
  NSString *withPort = url.port ? [NSString stringWithFormat:@"%@:%@", host, url.port] : host;
  NSString *path = url.path.length ? url.path : @"/";
  NSArray<NSURLQueryItem *> *query = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO].queryItems ?: @[];
  @synchronized(lock) {
    for (NSDictionary *rule in rules) {
      if ([rule[@"off"] boolValue]) continue;
      NSString *method = rule[@"method"];
      if (method && [method caseInsensitiveCompare:request.HTTPMethod ?: @"GET"] != NSOrderedSame) continue;
      NSRegularExpression *hosts = rule[@"hostPattern"], *paths = rule[@"pathPattern"];
      if (hosts && !whole(hosts, host) && !whole(hosts, withPort)) continue;
      if (paths && !whole(paths, path)) continue;
      BOOL asked = YES;
      for (NSArray<NSString *> *pair in rule[@"query"]) {
        NSUInteger at = [query indexOfObjectPassingTest:^BOOL(NSURLQueryItem *item, __unused NSUInteger i, __unused BOOL *stop) {
          return [item.name isEqual:pair[0]] && [item.value ?: @"" isEqual:pair[1]];
        }];
        if (at == NSNotFound) asked = NO;
      }
      for (NSArray *header in rule[@"whenPatterns"]) {
        NSString *value = [request valueForHTTPHeaderField:header[0]];
        if (!value || !whole(header[1], value)) asked = NO;
      }
      if (!asked) continue;
      NSString *ruleId = rule[@"id"] ?: @"";
      if (!hasUse(rule, NO)) continue;
      if (unread && [rule[@"has"] count] && !*unasked) *unasked = ruleId;
      if (!bodyHolds(rule[@"has"], unread ? nil : text)) continue;
      if (!hasUse(rule, YES)) continue;
      return rule;
    }
  }
  return nil;
}

/// When `bytes` more have passed a link of `rate` bytes a second, 0 down and 1 up; now where it has no limit.
static CFAbsoluteTime linkPassed(int way, double rate, NSUInteger bytes) {
  CFAbsoluteTime now = CFAbsoluteTimeGetCurrent();
  if (rate <= 0 || bytes == 0) return now;
  @synchronized(lock) {
    linkFree[way] = MAX(now, linkFree[way]) + bytes / rate;
    return linkFree[way];
  }
}

/// From one moment of a request to another in milliseconds, or -1 where either is not known.
static double span(NSDate *from, NSDate *to) {
  return from && to ? MAX(0, [to timeIntervalSinceDate:from] * 1000) : -1;
}

/// What the session measured of a request's last try: its phases, its protocol and address, whether the connection
/// was there already and whether the answer came from the cache, and the bytes of the body as they came.
static NSDictionary *timingsOf(NSURLSessionTaskTransactionMetrics *m) {
  if (!m) return nil;
  NSMutableDictionary *t = [@{
    @"dns": @(span(m.domainLookupStartDate, m.domainLookupEndDate)),
    @"connect": @(span(m.connectStartDate, m.connectEndDate)),
    @"tls": @(span(m.secureConnectionStartDate, m.secureConnectionEndDate)),
    @"wait": @(span(m.requestStartDate, m.responseStartDate)),
    @"receive": @(span(m.responseStartDate, m.responseEndDate)),
    @"reused": @(m.isReusedConnection),
    @"cache": @(m.resourceFetchType == NSURLSessionTaskMetricsResourceFetchTypeLocalCache),
    @"wire": @(m.countOfResponseBodyBytesReceived),
  } mutableCopy];
  if (m.networkProtocolName) t[@"proto"] = m.networkProtocolName;
  if (m.remoteAddress) t[@"ip"] = m.remoteAddress;
  return t;
}

/// What this way cannot see, said in the log as the app makes it: a web view's requests run in WebKit's processes, and a
/// background session's in the system's. A read then says how many there were, where an empty list would read as an app
/// that asked for nothing. A WebSocket task, which no protocol of the URL loading system carries, NetProbeSockets.h lists.
static _Thread_local int unseenDepth;
static BOOL webViewsWatched;

/// Puts `counting` in place of a method, given the one it replaces to call. Each passes what it is given and what it
/// gets as plain pointers, so that who owns an object is as it was: an init takes its receiver and gives one back. A
/// method the class only inherits is overridden on the class alone: its parent's stays, for every other child.
static void watch(Class owner, SEL selector, BOOL ofClass, id (^counting)(IMP original)) {
  Class holder = ofClass ? object_getClass(owner) : owner;
  Method m = class_getInstanceMethod(holder, selector);
  if (!m) return;
  IMP counted = imp_implementationWithBlock(counting(method_getImplementation(m)));
  if (!class_addMethod(holder, selector, counted, method_getTypeEncoding(m))) method_setImplementation(m, counted);
}

/// One line for what was made, however many of its own methods the making goes through.
static void *unseenBy(NSString *what, void * (^make)(void)) {
  if (unseenDepth++ == 0) writeEntry(@{@"unseen": what});
  void *made = make();
  unseenDepth--;
  return made;
}

/// A method that takes one object, as a configuration's for a background session, or a web view's init from a coder.
static void watchOne(Class owner, SEL selector, BOOL ofClass, NSString *what) {
  watch(owner, selector, ofClass, ^id(IMP original) {
    return ^void *(void *self, void *one) {
      return unseenBy(what, ^{
        return ((void *(*)(void *, SEL, void *))original)(self, selector, one);
      });
    };
  });
}

/// The web views an app makes, once WebKit is in the process: an app that loads it late is watched from its next request.
static void watchWebViews(void) {
  Class web = objc_getClass("WKWebView");
  if (webViewsWatched || !web) return;
  webViewsWatched = YES;
  SEL framed = NSSelectorFromString(@"initWithFrame:configuration:");
  watch(web, framed, NO, ^id(IMP original) {
    return ^void *(void *self, CGRect frame, void *configuration) {
      return unseenBy(@"webview", ^{
        return ((void *(*)(void *, SEL, CGRect, void *))original)(self, framed, frame, configuration);
      });
    };
  });
  watchOne(web, NSSelectorFromString(@"initWithCoder:"), NO, @"webview");
}

/// The background sessions and the web views an app makes.
static void watchUnseen(void) {
  watchOne(NSURLSessionConfiguration.class, @selector(backgroundSessionConfigurationWithIdentifier:), YES, @"background");
  watchWebViews();
}
