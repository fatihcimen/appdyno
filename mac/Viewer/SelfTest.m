// The viewer tested as it runs, with no device and no window: real frames through the real reader and
// decoder, bad input, and the arithmetic a window depends on. One JSON line per check, then the verdict.
#import "SelfTest.h"
#import "Choices.h"
#import "FirstRun.h"
#import "Place.h"
#import "SelfTestHub.h"
#import "SelfTestNetworkRules.h"
#import "SelfTestParts.h"
#import "Words.h"
#import <arpa/inet.h>
#import <sys/socket.h>
#import <sys/stat.h>

static int gFailed;
/// When the self test began: each line says how far in it came, so a run its time limit ended says where its time went.
static uint64_t gBegan;
/// The check said last in this group: an exception came in the one after it.
static NSString *_Nullable gLastCheck;

static NSNumber *msIn(void) {
  return @((clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - gBegan) / 1000000);
}

void MVCheck(NSString *name, BOOL ok, NSString *_Nullable detail) {
  gLastCheck = name;
  NSString *refused = MVClicksRefused();
  if (!ok && refused) return MVSkip(name, refused);
  if (!ok) gFailed++;
  NSMutableDictionary *line = [@{@"check": name,
                                 @"ok": @(ok),
                                 @"ms": msIn()} mutableCopy];
  if (detail) line[@"detail"] = detail;
  MVEmit(line);
}

void MVSkip(NSString *name, NSString *why) {
  gLastCheck = name;
  MVEmit(@{@"check": name, @"skipped": why, @"ms": msIn()});
}

@implementation MVTestSink {
  MVStats *_stats;
}
- (instancetype)init {
  if ((self = [super init])) {
    _stats = [MVStats new];
    _captured = [NSCountedSet new];
  }
  return self;
}
- (MVStats *)stats {
  return _stats;
}
- (void)source:(id)from size:(CGSize)size codec:(NSString *)codec {
  self.sizes++;
  self.lastSize = size;
  self.lastCodec = codec;
}
- (void)source:(id)from surface:(IOSurfaceRef)surface {
  self.lastSurface = (__bridge id)surface;
  self.surfaces++;
}
- (void)source:(id)from image:(CVImageBufferRef)image {
  self.lastFormat = CVPixelBufferGetPixelFormatType(image);
  self.lastImage = (__bridge id)image;
  NSNumber *captured = CFBridgingRelease(CVBufferCopyAttachment(image, MVCapturedAt, NULL));
  if (captured) @synchronized(self) {
      [_captured addObject:captured];
    }
  self.images++;
}
- (void)source:(id)from lost:(NSString *)why fatal:(BOOL)fatal {
  self.lost = why;
}
- (void)source:(id)from turns:(int)turns {
}
- (void)source:(id)from needsKey:(int)failures {
  self.keyRequests++;
  self.lastFailures = failures;
}
- (BOOL)waitForKeyRequests:(int)count {
  for (int i = 0; i < 300 && self.keyRequests < count; i++) usleep(10000);
  return self.keyRequests >= count;
}
- (BOOL)waitForImages:(int)count {
  for (int i = 0; i < 1000 && self.images < count; i++) usleep(10000);
  return self.images >= count;
}
- (BOOL)waitForLost {
  for (int i = 0; i < 500 && !self.lost; i++) usleep(10000);
  return self.lost != nil;
}
@end

static void writeBytes(int fd, const void *from, size_t length) {
  const uint8_t *p = from;
  while (length) {
    ssize_t put = write(fd, p, length);
    if (put <= 0) return;
    p += put;
    length -= put;
  }
}

static void sendFrame(int fd, uint8_t type, const void *payload, size_t length) {
  uint32_t big = htonl((uint32_t)length);
  // two threads write here, the test's and the one answering pings, and a frame must not take the other's in its middle
  @synchronized([MVTestSink class]) {
    writeBytes(fd, &big, 4);
    writeBytes(fd, &type, 1);
    writeBytes(fd, payload, length);
  }
}

static void sendJson(int fd, NSDictionary *message) {
  NSData *body = [NSJSONSerialization dataWithJSONObject:message options:0 error:NULL];
  sendFrame(fd, 0, body.bytes, body.length);
}

static void sendVideo(int fd, NSData *frame) {
  NSMutableData *payload = [NSMutableData dataWithLength:20];
  [payload appendData:frame];
  sendFrame(fd, 2, payload.bytes, payload.length);
}

/// Answers a stream's clock pings for as long as the connection lasts, as the agent does. On a number of its own: the test
/// closes `fd`, and the next socket takes that number, whose bytes this thread would then read.
static void answerRequests(int fd, void (^_Nullable onStart)(void)) {
  int own = dup(fd);
  [NSThread detachNewThreadWithBlock:^{
    for (;;) {
      uint8_t head[5];
      ssize_t got = 0;
      while (got < 5) {
        ssize_t n = read(own, head + got, 5 - got);
        if (n <= 0) goto done;
        got += n;
      }
      uint32_t length = ntohl(*(uint32_t *)head);
      if (length > 1 << 20) goto done;
      NSMutableData *body = [NSMutableData dataWithLength:length];
      size_t have = 0;
      while (have < length) {
        ssize_t n = read(own, (uint8_t *)body.mutableBytes + have, length - have);
        if (n <= 0) goto done;
        have += n;
      }
      NSDictionary *m = [NSJSONSerialization JSONObjectWithData:body options:0 error:NULL];
      if ([m[@"method"] isEqual:@"stream.clock"]) sendJson(own, @{@"id": m[@"id"],
                                                                  @"result": @{@"now": @(MVNowMs() * 1e6)}});
      else if ([m[@"method"] isEqual:@"stream.start"] && onStart) onStart();
    }
  done:
    close(own);
  }];
}

/// The agent hangs up: that thread's number keeps the socket open until it is told.
static void hangUp(int fd) {
  shutdown(fd, SHUT_RDWR);
  close(fd);
}

typedef struct {
  MVSourceStream *source;
  int agent;
} Connection;

static Connection connectStream(MVTestSink *sink, BOOL hevc, void (^_Nullable onStart)(void)) {
  int pair[2];
  socketpair(AF_UNIX, SOCK_STREAM, 0, pair);
  int on = 1;
  setsockopt(pair[0], SOL_SOCKET, SO_NOSIGPIPE, &on, sizeof on);
  setsockopt(pair[1], SOL_SOCKET, SO_NOSIGPIPE, &on, sizeof on);
  MVSourceStream *source = [[MVSourceStream alloc] initWithOptions:@{@"token": @"t", @"codec": hevc ? @"hevc" : @"h264"} sink:sink];
  answerRequests(pair[1], onStart);
  [source runOnDescriptor:pair[0]];
  return (Connection){source, pair[1]};
}

static void checkNals(void) {
  const uint8_t two[] = {0, 0, 0, 1, 0x67, 0xAA, 0, 0, 1, 0x68, 0xBB, 0, 0, 0};
  __block int count = 0;
  __block size_t first = 0, second = 0;
  MVForEachNal(two, sizeof two, ^(__unused const uint8_t *nal, size_t length) {
    if (count == 0) first = length;
    else second = length;
    count++;
  });
  MVCheck(@"nal: three- and four-byte starts", count == 2 && first == 2 && second == 5, nil);
  count = 0;
  MVForEachNal(two, 0, ^(__unused const uint8_t *nal, __unused size_t length) {
    count++;
  });
  const uint8_t cut[] = {0, 0, 1};
  MVForEachNal(cut, sizeof cut, ^(__unused const uint8_t *nal, __unused size_t length) {
    count++;
  });
  MVCheck(@"nal: empty and cut input", count == 0, nil);
  // bytes as an enemy would send them: the checks are in the bounds, and a crash fails the whole run
  enum { kNoise = 4096 };
  uint8_t bytes[kNoise];
  uint8_t *noise = bytes;
  srand48(7);
  __block size_t seen = 0;
  for (int round = 0; round < 200; round++) {
    for (size_t i = 0; i < kNoise; i++) noise[i] = (uint8_t)(lrand48() % (round % 2 ? 2 : 256));
    MVForEachNal(noise, kNoise, ^(const uint8_t *nal, size_t length) {
      if (nal >= noise && nal + length <= noise + kNoise) seen++;
      else gFailed++;
    });
  }
  MVCheck(@"nal: random bytes stay in bounds", gFailed == 0 && seen > 0, nil);
}

static void checkCodec(BOOL hevc) {
  NSString *name = hevc ? @"hevc" : @"h264";
  NSArray<MVTestFrame *> *frames = MVEncodeFrames(hevc, 30, 10);
  if (frames.count < 15) return MVSkip(name, @"no encoder on this Mac");
  MVTestSink *sink = [MVTestSink new];
  __block BOOL started = NO;
  Connection c = connectStream(sink, hevc, ^{
    started = YES;
  });
  for (int i = 0; i < 100 && !started; i++) usleep(10000);
  MVCheck([name stringByAppendingString:@": asks to start"], started, nil);
  BOOL all = YES;
  int sent = 0;
  // one at a time, as a stream comes: a burst is dropped to its next key, as it should be
  for (MVTestFrame *frame in frames) {
    sendVideo(c.agent, frame.data);
    all = all && [sink waitForImages:++sent];
  }
  MVCheck([name stringByAppendingString:@": every frame decoded"], all, [NSString stringWithFormat:@"%d of %lu", sink.images, (unsigned long)frames.count]);
  MVCheck([name stringByAppendingString:@": its size"], sink.lastSize.width == 320 && sink.lastSize.height == 240, nil);
  NSDictionary *report = sink.stats.report;
  MVCheck([name stringByAppendingString:@": counted"], [report[@"arrived"] intValue] == (int)frames.count, [report description]);

  // a keyframe whose slices are broken: the decoder fails or says nothing, and the picture never shows it
  int requests = sink.keyRequests;
  NSMutableData *broken = [frames[0].data mutableCopy];
  uint8_t *bytes = broken.mutableBytes;
  __block size_t sliceAt = 0;
  MVForEachNal(bytes, broken.length, ^(const uint8_t *nal, __unused size_t length) {
    sliceAt = (size_t)(nal - bytes);
  });
  for (size_t i = sliceAt + 6; i < broken.length; i++) bytes[i] = (uint8_t)(i * 31);
  sendVideo(c.agent, broken);
  usleep(300000);
  MVCheck([name stringByAppendingString:@": a broken keyframe asks for another"], sink.keyRequests > requests && sink.lastFailures > 0, nil);
  int shownBefore = sink.images;
  sendVideo(c.agent, frames[0].data);
  MVCheck([name stringByAppendingString:@": a good keyframe after it shows"], [sink waitForImages:shownBefore + 1], nil);

  // a loss: the picture freezes, until a keyframe
  int before = sink.images;
  NSUInteger firstKey = [frames indexOfObjectPassingTest:^BOOL(MVTestFrame *f, NSUInteger i, __unused BOOL *stop) {
    return i > 0 && f.key;
  }];
  NSMutableData *garbage = [frames[1].data mutableCopy];
  for (NSUInteger i = 8; i < garbage.length; i++) ((uint8_t *)garbage.mutableBytes)[i] ^= 0x5a;
  [sink.stats report];
  [c.source setHidden:YES];
  [c.source setHidden:NO];
  sendVideo(c.agent, garbage);
  sendVideo(c.agent, frames[2].data);
  usleep(200000);
  MVCheck([name stringByAppendingString:@": no picture before a keyframe"], sink.images == before, [NSString stringWithFormat:@"%d then %d", before, sink.images]);
  if (firstKey != NSNotFound) {
    sendVideo(c.agent, frames[firstKey].data);
    MVCheck([name stringByAppendingString:@": a keyframe brings it back"], [sink waitForImages:before + 1], nil);
  }
  // a covered window reads frames and draws none
  before = sink.images;
  [c.source setHidden:YES];
  usleep(20000);
  sendVideo(c.agent, frames[0].data);
  usleep(200000);
  MVCheck([name stringByAppendingString:@": hidden draws nothing"], sink.images == before, nil);
  [c.source setHidden:NO];
  sendVideo(c.agent, frames[0].data);
  MVCheck([name stringByAppendingString:@": back with a keyframe"], [sink waitForImages:before + 1], nil);
  hangUp(c.agent);
  MVCheck([name stringByAppendingString:@": the end of the connection is seen"], [sink waitForLost], sink.lost);
  [c.source stop];
}

static void checkBroken(void) {
  MVTestSink *sink = [MVTestSink new];
  Connection c = connectStream(sink, NO, nil);
  uint32_t huge = htonl(0x7fffffff);
  uint8_t type = 2;
  writeBytes(c.agent, &huge, 4);
  writeBytes(c.agent, &type, 1);
  MVCheck(@"stream: a frame over the limit ends it", [sink waitForLost] && [sink.lost containsString:@"limit"], sink.lost);
  [c.source stop];
  hangUp(c.agent);

  sink = [MVTestSink new];
  c = connectStream(sink, NO, nil);
  const uint8_t junk[] = {1, 2, 3};
  sendFrame(c.agent, 2, junk, sizeof junk);
  sendFrame(c.agent, 9, junk, sizeof junk);
  sendFrame(c.agent, 0, junk, sizeof junk);
  sendVideo(c.agent, [NSData dataWithBytes:junk length:sizeof junk]);
  usleep(100000);
  MVCheck(@"stream: short and unknown frames are passed over", sink.lost == nil && sink.images == 0, sink.lost);
  sendJson(c.agent, @{@"id": @0,
                      @"error": @{@"message": @"no encoder took this display"}});
  MVCheck(@"stream: a refusal says why", [sink waitForLost] && [sink.lost containsString:@"encoder"], sink.lost);
  [c.source stop];
  hangUp(c.agent);
}

/// What a group may set for its checks, as the run began: an exception that ended one left them on for every group after
/// it, Turkish for English and its own size of text, and a tap left on by the last took the verdict's own line.
static void switchesBack(void) {
  MVTestTurkish(NO);
  MVTestSlowConnect(0);
  MVTestWithoutColor(-1);
  MVTestStrongContrast(-1);
  MVHoldStill(NO);
  MVTapEmits(nil);
  MVTapAsks(nil);
  MVTipsBehind(NO);
  MVFirstRunToday(nil);
  MVSetPaneText(MVPaneTextSmall);
}

/// A group of checks: one that fails after a click of its own that could not be posted says why, and an exception that
/// ends one fails by the group's name, with the check it came in, never by ending the run, so that the groups after it
/// are still checked: a run whose group ended so once said 1 failed, its checks 1,677 of 2,076. What the group let go of
/// goes at its end, and so do the windows it left ordered in: held to the run's end, by its pool and the app's list of
/// windows, they and all they held came to 7.6 GB.
static void inGroup(const char *body, void (^checks)(void)) {
  if (!MVPartTakes()) return;
  MVClicksAnew();
  @autoreleasepool {
    NSArray<NSWindow *> *before = NSApp.windows ?: @[];
    gLastCheck = nil;
    @try {
      checks();
    } @catch (NSException *e) {
      MVClicksAnew();
      NSString *name = [@(body) stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"^{}; "]];
      NSString *where = gLastCheck ? [NSString stringWithFormat:@"the check after \"%@\"", gLastCheck] : @"its first check";
      MVCheck([NSString stringWithFormat:@"group %@: ended by an exception", name], NO, [NSString stringWithFormat:@"%@: %@, in %@", e.name, e.reason, where]);
    }
    MVCloseLeft(before);
  }
  // ended or thrown, once its windows are gone: a size of text set again lays out every pane still standing
  switchesBack();
}
/// A group named by what it calls, as written: `group(^{ MVCheckStill(); })` is MVCheckStill().
#define group(checks) inGroup(#checks, checks)

int MVSelfTest(NSString *fixtures) {
  gBegan = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
  // before any check, so that one failing cannot reach this Mac's pasteboard, which is a person's
  MVPlaceBehind(YES);
  // motion as a Mac with it on has it, whatever this one asks: GitHub's runners ask for less. A check of a cut holds still
  MVHoldStill(NO);
  MVTestMotion();
  // the release's sweep judges the window's times on this Mac, and a sweep for pictures takes them: each asks nothing else
  const char *budgets = getenv("APPDYNO_SPEED_BUDGETS");
  BOOL refused = getenv("APPDYNO_VIEWER_NO_CLICKS") != NULL;
  if (getenv("APPDYNO_SWEEP_LOOK") || budgets || refused) {
    // how smoothly the hub moves, in a process of its own: each warms the other's first times, or leaves a window at work;
    // and on a Mac that gives no leave to click, a bar's buttons and a goal's steps, which once ended the run there
    if (refused) {
      group(^{ MVCheckFrame(); });
      group(^{ MVCheckPaths(); });
    } else if (getenv("APPDYNO_SWEEP_LOOK")) MVCheckSweep(fixtures);
    else if (budgets && !strcmp(budgets, "smooth")) MVCheckSmooth(fixtures);
    else MVCheckSpeed();
    MVCheckNoneOnScreen(@"the run");
    MVPartDone(gFailed);
    return gFailed ? 1 : 0;
  }
  group(^{ checkNals(); });
  group(^{ MVCheckInputMaths(); });
  group(^{ MVCheckTurns(); });
  group(^{ MVCheckStats(); });
  group(^{ MVCheckPixels(); });
  group(^{ MVCheckPipe(); });
  group(^{ MVCheckRecorder(); });
  group(^{ MVCheckKeyboard(); });
  // while the process is young: what it measures is what a long life adds
  group(^{ MVCheckAged(); });
  group(^{ MVCheckFrame(); });
  group(^{ MVCheckLook(); });
  group(^{ MVCheckWaits(); });
  group(^{ MVCheckToast(); });
  group(^{ MVCheckPaneHeads(); });
  group(^{ MVCheckPaneParts(); });
  group(^{ MVCheckPerfPane(); });
  group(^{ MVCheckFlow(); });
  group(^{ MVCheckFlowExport(); });
  group(^{ MVCheckShell(); });
  group(^{ MVCheckConnecting(); });
  group(^{ MVCheckInspectorWidth(); });
  group(^{ MVCheckStill(); });
  group(^{ MVCheckFold(); });
  group(^{ MVCheckDots(); });
  group(^{ MVCheckKept(); });
  group(^{ MVCheckPlaces(); });
  group(^{ MVCheckPaths(); });
  group(^{ MVCheckTestsPage(); });
  group(^{ MVCheckTestsBehind(); });
  group(^{ MVCheckConnect(); });
  group(^{ MVCheckHubDevices(); });
  group(^{ MVCheckHubOpen(); });
  group(^{ MVCheckHarWindow(); });
  group(^{ MVCheckKeys(); });
  group(^{ MVCheckMenuWalk(); });
  group(^{ MVCheckBar(); });
  group(^{ MVCheckPlaceDevice(); });
  group(^{ MVCheckNewSystems(); MVCheckLighter(); });
  group(^{ MVCheckUpdates(); });
  group(^{ MVCheckSettings(); });
  group(^{ MVCheckProblem(); });
  group(^{ MVCheckLinks(); });
  group(^{ MVCheckPush(); });
  group(^{ MVCheckPushLines(); });
  group(^{ MVCheckDevice(); });
  MVPartBegins(2);
  group(^{ MVCheckPanes(); });
  group(^{ MVCheckNetworkRuleForms(fixtures); });
  group(^{ MVCheckNetworkRuleTakes(); MVCheckNetworkProblems(fixtures); });
  group(^{ MVCheckViews(fixtures); });
  group(^{ MVCheckOutline(); });
  group(^{ MVCheckData(); });
  group(^{ MVCheckDesign(); });
  group(^{ MVCheckAsk(); });
  group(^{ MVCheckWelcome(fixtures); });
  group(^{ MVCheckRunPage(); });
  group(^{ MVCheckPool(); });
  group(^{ MVCheckSpeed(); });
  group(^{ MVCheckSmooth(fixtures); });
  MVPartBegins(3);
  group(^{ MVCheckSweep(fixtures); });
  group(^{ checkBroken(); });
  group(^{ checkCodec(NO); });
  group(^{ checkCodec(YES); });
  group(^{ MVCheckHevc444(fixtures); });
  // the one way to a board, not the general board's count: that is the whole Mac's, and anything else copying moves it
  MVCheck(@"pasteboard: a viewer kept behind copies to a board of its own", ![MVPlaceBoard().name isEqual:NSPasteboardNameGeneral], nil);
  MVCheckNoneOnScreen(@"the run");
  MVPartDone(gFailed);
  return gFailed ? 1 : 0;
}
