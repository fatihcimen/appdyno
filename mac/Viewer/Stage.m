// One device's stream and what shows it, in a window of its own or a room of the hub's. A source feeds a stage, and a
// parent's messages about the device come here.
#import "AuditPane.h"
#import "HubParts.h"
#import "Motion.h"
#import "NetworkPane.h"
#import "Place.h"
#import "StageParts.h"
#import "Viewer.h"
#import "ViewsPane.h"
#import <os/lock.h>
#import <stdatomic.h>

/// How long the main thread leaves a stream's pictures before it follows the latest again: what the window reads of one, the
/// ground's hue, it reads at most every 2 s, and a hop for each picture woke the main thread 60 to 120 times a second for it.
static const double kFollowSeconds = 0.5;

@implementation MVStage

- (instancetype)initNamed:(nullable NSString *)name room:(nullable NSView *)room windowless:(BOOL)windowless {
  if ((self = [super init])) {
    _stats = [MVStats new];
    _stats.stage = name;
    _name = [name copy];
    _room = room;
    _windowless = windowless;
  }
  return self;
}

- (MVStats *)stats {
  return _stats;
}

- (void)say:(NSDictionary *)message {
  if (!_name) return MVEmit(message);
  NSMutableDictionary *tagged = [message mutableCopy];
  tagged[@"stage"] = _name;
  MVEmit(tagged);
}

- (NSDictionary *)report {
  NSDictionary *report = _stats.report;
  if (!_name) return report;
  NSMutableDictionary *tagged = [report mutableCopy];
  tagged[@"stage"] = _name;
  return tagged;
}

- (void)showReport:(NSDictionary *)report {
  [_window showStats:report];
}

- (void)tick:(NSDictionary *)message {
  id<MVSource> source;
  @synchronized(self) {
    source = _source;
    // the first may come on the heels of its `attach`, before the source is made: the attach goes through the main
    // queue, and a window of its own makes it a pass later still. The newest is kept for the source, as on a still
    // screen no other comes, where the window waited 15 s for the session to try again
    if (!source) _earlyTick = message;
  }
  if ([(id)source respondsToSelector:@selector(tick:)]) [source tick:message];
}

- (void)poke:(NSDictionary *)m {
  if (m[@"clickOn"]) return [_window pokeClick:m[@"clickOn"]];
  if (m[@"menu"]) return [_window pokeMenu:m[@"menu"]];
  if (m[@"key"]) return [_window pokeKey:m[@"key"]];
  if (m[@"text"]) return [_window pokeText:m[@"text"]];
  if (m[@"button"]) return [_window pokeButton:m[@"button"]];
  if ([m[@"done"] boolValue]) return [_window.overlay done:self];
  if (m[@"pane"]) return [_window showPane:[m[@"pane"] integerValue]];
  if (m[@"journey"]) return [self say:@{@"op": @"control", @"name": @"journey", @"file": m[@"journey"]}];
  if (m[@"control"]) return [_window perform:m[@"control"]];
  if (m[@"link"]) return [_window.inspector.links fill:m[@"link"] app:m[@"app"]];
  if (m[@"push"]) return [_window.inspector.push fill:m[@"push"]];
  if (m[@"pushState"]) return [self say:_window.inspector.push.state];
  if ([m[@"pushPick"] isKindOfClass:NSDictionary.class]) return [self say:[_window.inspector.push pick:m[@"pushPick"]]];
  if (m[@"condition"]) return [_window.inspector.device set:m[@"condition"] to:m[@"value"] ?: @""];
  if (m[@"issue"]) return [_window.inspector.audit choose:[m[@"issue"] description]];
  // a HAR opened and a request chosen in the Network window, as a person does both
  if (m[@"har"] || m[@"request"]) [_window.inspector.network openWindow:YES];
  if (m[@"har"]) return [_window.inspector.network openHar:[m[@"har"] description]];
  if (m[@"request"]) return [_window.inspector.network chooseRequest:[m[@"request"] description]];
  if (m[@"network"]) return [_window.inspector.network openWindow:[m[@"network"] isEqual:@"open"]];
  if ([m[@"viewsAt"] isKindOfClass:NSDictionary.class]) return [self say:[_window.inspector.views clickAt:m[@"viewsAt"]]];
  if (m[@"app"]) return [_window.inspector pokeApp:[m[@"app"] description]];
  if (m[@"click"]) return [_window chooseClick:m[@"click"]];
  double x = [m[@"x"] doubleValue], y = [m[@"y"] doubleValue];
  if ([m[@"hover"] boolValue]) return [_window pokeHoverX:x y:y];
  if (m[@"seconds"]) return [_window pokeX:x y:y toX:[(m[@"x2"] ?: m[@"x"]) doubleValue] toY:[(m[@"y2"] ?: m[@"y"]) doubleValue] seconds:[m[@"seconds"] doubleValue]];
  [_window pokeX:x y:y right:[m[@"right"] boolValue]];
}

- (void)record:(NSDictionary *)m {
  if ([(id)_source respondsToSelector:@selector(startRecording:)]) [(MVSourceStream *)_source startRecording:m[@"file"]];
  else [self say:@{@"op": @"recorded", @"why": @"this kind of picture is not recorded here", @"frames": @0}];
}

- (void)recordStop {
  if (![self endRecording:nil]) [self say:@{@"op": @"recorded", @"frames": @0, @"why": @"nothing was being recorded"}];
}

- (BOOL)endRecording:(nullable NSString *)why {
  id<MVSource> source;
  @synchronized(self) {
    source = _source;
  }
  NSDictionary *told;
  // one at a time, of all stages: a second thread that ends the process waits here for a movie the first is still ending
  @synchronized(MVStage.class) {
    told = [(id)source respondsToSelector:@selector(finishRecording)] ? [(MVSourceStream *)source finishRecording] : nil;
  }
  if (!told) return NO;
  NSMutableDictionary *answer = [told mutableCopy];
  answer[@"op"] = @"recorded";
  if (why && !answer[@"why"]) answer[@"why"] = why;
  [self say:answer];
  return YES;
}

- (void)quit {
  [self keepStill];
  [self detach];
  [self say:@{@"op": @"closed"}];
  if (!self.onGone) exit(0);
  [_window leave];
  self.onGone();
}

- (void)handle:(NSString *)op message:(NSDictionary *)m {
  if ([op isEqual:@"attach"]) return [self attach:m];
  if ([op isEqual:@"detach"]) {
    // a tick kept for a source to come was the stream's that ends here
    @synchronized(self) {
      _earlyTick = nil;
    }
    return [self detach];
  }
  if ([op isEqual:@"status"]) return [self showStatus:m];
  if ([op isEqual:@"raise"]) return [_window raise];
  if ([op isEqual:@"turns"]) {
    if ([(id)_source respondsToSelector:@selector(setTurns:)]) [_source setTurns:[m[@"turns"] intValue] & 3];
    if (m[@"w"] && [(id)_source respondsToSelector:@selector(showSized:)]) [(MVSourceSurface *)_source showSized:CGSizeMake([m[@"w"] doubleValue], [m[@"h"] doubleValue])];
    return;
  }
  if ([op isEqual:@"record"]) return [self record:m];
  if ([op isEqual:@"recordStop"]) return [self recordStop];
  if ([op isEqual:@"agent"]) return [_window setDriving:[m[@"driving"] boolValue] tool:m[@"tool"] ?: @"" client:m[@"client"]];
  if ([op isEqual:@"banner"]) return [_window askPerson:m];
  if ([op isEqual:@"approval"]) return [_window askApproval:m];
  if ([op isEqual:@"activity"]) return [_window addActivity:m];
  if ([op isEqual:@"apps"]) return [_window showApps:m];
  if ([op isEqual:@"perf"]) return [_window showPerf:m];
  if ([op isEqual:@"flow"]) return [_window showFlow:m];
  if ([op isEqual:@"element"]) return [_window showElement:m];
  if ([op isEqual:@"measuring"] || [op isEqual:@"measured"]) return [_window showMeasure:m];
  if ([op isEqual:@"results"]) return [_window.inspector.perf showHistory:m];
  if ([op isEqual:@"logs"]) return [_window.inspector.logs show:m];
  if ([op isEqual:@"crashes"]) return [_window.inspector.logs showCrashes:m];
  if ([op isEqual:@"network"]) return [_window.inspector.network show:m];
  if ([op isEqual:@"audit"]) return [_window.inspector.audit show:m];
  if ([op isEqual:@"answer"]) return [[_window.inspector answering:m[@"name"] ?: @""] show:m];
  if ([op isEqual:@"note"]) return [_window sayNote:m[@"text"] ?: @""];
  if ([op isEqual:@"toast"]) return [_window sayResult:m];
  if ([op isEqual:@"recording"]) return [_window setRecording:[m[@"on"] boolValue]];
  if ([op isEqual:@"pair"]) return [_window setPair:m];
  if ([op isEqual:@"touchAt"]) return [_window.overlay showTouchAtX:[m[@"x"] doubleValue] y:[m[@"y"] doubleValue] agent:[m[@"agent"] boolValue]];
  if ([op isEqual:@"copied"]) return MVCopyImage(m[@"file"]);
  if ([op isEqual:@"copyText"]) return MVCopyText(m[@"text"] ?: @"", MVPlaceBoard());
  if ([op isEqual:@"poke"]) return [self poke:m];
  if ([op isEqual:@"snapshot"]) {
    NSString *file = m[@"file"] ?: @"";
    void (^said)(BOOL) = ^(BOOL ok) {
      [self say:@{@"op": @"snapped", @"file": file, @"ok": @(ok)}];
    };
    if (!_window) return said(NO);
    return [_window snapshot:file screen:[m[@"screen"] boolValue] then:said];
  }
  if ([op isEqual:@"mark"]) return [_stats mark:[m[@"bigger"] boolValue]];
  if ([op isEqual:@"watch"]) return [self watch:m];
  if ([op isEqual:@"quit"]) return [self quit];
}

/// One at a time: it reads the frames a window shows, on the way to it, and leaves them as they are.
- (void)watch:(NSDictionary *)m {
  if (_watch) return [self say:@{@"op": @"watched", @"id": m[@"id"] ?: @"", @"why": @"another watch is running on this stream"}];
  MVWatch *watch = [[MVWatch alloc] initWithId:m[@"id"] ?: @"" ms:[m[@"ms"] doubleValue] strip:[m[@"strip"] boolValue]];
  _watch = watch;
  atomic_store(&_watching, true);
  // a still screen sends nothing, and its time runs out all the same
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(watch.ms * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
    if (!watch.started) [self endWatch:watch];
  });
}

- (void)endWatch:(MVWatch *)watch {
  if (_watch != watch) return;
  _watch = nil;
  atomic_store(&_watching, false);
  [self say:watch.finish];
}

- (void)watchImage:(CVImageBufferRef)image {
  MVWatch *watch = _watch;
  BOOL started = watch.started;
  [watch addImage:image turns:_turns];
  if (!watch.started || started) return;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(watch.ms * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
    [self endWatch:watch];
  });
}

- (void)detach {
  _attaching++;
  // a movie is one stream's frames and cannot go on into the next: it ends here, said as a stop says it
  if ([self endRecording:@"the stream ended, so the movie ends here"]) [_window setRecording:NO];
  id<MVSource> source;
  @synchronized(self) {
    source = _source;
    _source = nil;
  }
  [source stop];
  [_stats reset];
  _lastSized = nil;
  _codec = nil;
  _turns = 0;
}

- (void)attach:(NSDictionary *)m {
  // a room made for its first device is timed as an act of its own
  MV_PROBE(MVProbeAction(_window ? @"attach" : @"room", MVNowMs()));
  [self detach];
  NSDictionary *options = m[@"source"];
  Class kind = [options isKindOfClass:NSDictionary.class] ? MVSourceClasses()[options[@"kind"]] : nil;
  if (!kind) return [self say:@{@"op": @"lost", @"why": @"unknown source", @"fatal": @YES}];
  if (!_windowless && (!_window || _raising)) {
    BOOL raising = _raising;
    if (!_window) [self makeWindow];
    // a window of its own is made in one pass and ordered in the next: the two at once held the main thread for a
    // fifth of a second as the process began. One made to say Connecting is ordered in the pass after it, and its attach
    // waits a pass more: come as it was made, the two held the main thread 170 ms. A detach or another attach meanwhile
    // takes this one's place
    if (!_room) {
      NSUInteger attaching = _attaching;
      dispatch_block_t attach = ^{
        if (attaching == self->_attaching) [self attached:m kind:kind];
      };
      MVInPasses(raising ? @[^{}, attach] : @[attach]);
      return;
    }
  }
  [self attached:m kind:kind];
}

/// Before the first picture a window of its own stands with what the parent says, Connecting or what it waits for:
/// it waited for the attach, and a person who opened a device saw nothing, however long that took.
- (void)showStatus:(NSDictionary *)m {
  if (!_window && !_windowless && !_room) {
    [self makeWindow];
    // ordered a pass later, as an attach's window is: the two at once held the main thread as the process began. A pass
    // the main queue was handed on in may run on without a sleep: the next is the one after what was made is committed
    MVWindow *window = _window;
    _raising = YES;
    MVInPasses(@[^{
      self->_raising = NO;
      if (window == self->_window) [window raise];
    }]);
  }
  [_window setStatus:m];
}

- (void)makeWindow {
  _window = [[MVWindow alloc] initInRoom:_room];
  if (_kept) [_window leave];
  _window.behind = self.behind;
  _window.poses = self.poses;
  __weak MVStage *weak = self;
  // a window kept behind the rest is covered by design: it still shows what it gets
  if (!self.behind) {
    _window.onHidden = ^(BOOL hidden) {
      [weak setHidden:hidden];
    };
  }
}

- (void)attached:(NSDictionary *)m kind:(Class)kind {
  NSDictionary *options = m[@"source"];
  _attach = m;
  _still = NO;
  [_window configure:m];
  _stats.source = options[@"kind"];
  _stats.mode = @"";
  id<MVSource> source = [[kind alloc] initWithOptions:options sink:self];
  NSDictionary *early;
  @synchronized(self) {
    _source = source;
    early = _earlyTick;
    _earlyTick = nil;
  }
  [source start];
  if (early && [(id)source respondsToSelector:@selector(tick:)]) [source tick:early];
}

- (void)setHidden:(BOOL)hidden {
  _hidden = hidden;
  id<MVSource> source = _source;
  if ([(id)source respondsToSelector:@selector(setHidden:)]) [source setHidden:hidden || _kept];
}

- (BOOL)isCurrent:(id)from {
  @synchronized(self) {
    return from == _source;
  }
}

- (void)source:(id)from size:(CGSize)size codec:(NSString *)codec {
  atomic_fetch_add(&_shapes, 1);
  dispatch_async(dispatch_get_main_queue(), ^{
    self->_heard++;
    if (![self isCurrent:from]) return;
    self->_sourceSize = size;
    self->_codec = codec;
  });
}

/// What is told of the picture is its shape stood up, whatever kind of source turned it.
- (void)sayShape {
  CGSize size = _turns % 2 ? CGSizeMake(_sourceSize.height, _sourceSize.width) : _sourceSize;
  NSString *sized = [NSString stringWithFormat:@"%.0fx%.0f %@", size.width, size.height, _codec];
  if (!_codec || [sized isEqual:_lastSized]) return;
  _lastSized = sized;
  MV_PROBE(MVProbeAction(@"picture", MVNowMs()));
  _stats.size = size;
  [_window setTurns:_turns];
  [_window setPicture:size];
  [self say:@{@"op": @"first", @"w": @(size.width), @"h": @(size.height), @"codec": _codec}];
  // a source made under a covered window, or kept out of the room, hears of it only now: one that drew nothing had no
  // first picture to tell of
  if (_hidden || _kept) [self setHidden:_hidden];
}

/// A simulator's or an emulator's surface goes as a stream's picture does, wrapped with no copy: from the source's own thread
/// to the display layer, whatever the main thread is doing.
- (void)source:(id)from surface:(IOSurfaceRef)surface {
  CVPixelBufferRef image = NULL;
  if (CVPixelBufferCreateWithIOSurface(NULL, surface, NULL, &image) != kCVReturnSuccess) return;
  [self source:from image:image];
  CVBufferRelease(image);
}

/// On the source's thread: the picture goes to its layer at once, as a video's does, so a main thread at work holds no
/// frame back, and what the window does with it follows on the main thread, with the latest picture, now and then. One that
/// comes after a new size or turn goes there, behind its layout; a new size is laid out with it, and until then the window
/// stands as it was, on its last picture.
- (void)source:(id)from image:(CVImageBufferRef)image {
  if (![self isCurrent:from]) return;
  MV_PROBE(double handed = MVNowMs());
  uint64_t order = atomic_fetch_add(&_handed, 1) + 1;
  BOOL now = atomic_load(&_shapes) == atomic_load(&_laidOut);
  __unused BOOL took = now && [self take:image order:order];
  MV_PROBE(if (took) MVProbeShown(_stats, image, handed, MVNowMs()));
  // on its layer already, and the main thread follows the latest soon: nothing of this one is wanted there
  if (now && !atomic_load(&_watching) && atomic_exchange(&_following, true)) return;
  CVBufferRetain(image);
  dispatch_async(dispatch_get_main_queue(), ^{
    if ([self isCurrent:from]) {
      if (!now) {
        [self sayShape];
        atomic_store(&self->_laidOut, self->_heard);
      }
      __unused BOOL late = !now && [self take:image order:order];
      MV_PROBE(if (late) MVProbeShown(self->_stats, image, handed, -1));
      if (self->_watch) [self watchImage:image];
      [self follow];
    }
    CVBufferRelease(image);
  });
}

/// The window follows the latest picture, and looks again in a while, until no other came: the last one always reaches it.
- (void)follow {
  atomic_store(&_following, true);
  id latest = self.latest;
  if (latest && latest != _followed) {
    _followed = latest;
    [_window followImage:(__bridge CVImageBufferRef)latest];
  }
  if (_looksAgain) return;
  _looksAgain = YES;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kFollowSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    self->_looksAgain = NO;
    atomic_store(&self->_following, false);
    // one that came as the flag fell sent nothing here, and is followed now
    if (self.latest != self->_followed) [self follow];
  });
}

- (nullable id)latest {
  os_unfair_lock_lock(&_taking);
  id latest = _latest;
  os_unfair_lock_unlock(&_taking);
  return latest;
}

/// A picture to its layer, from any thread, unless a later one is there already: one that waited for its layout never
/// covers a picture that came after it.
- (BOOL)take:(CVImageBufferRef)image order:(uint64_t)order {
  os_unfair_lock_lock(&_taking);
  BOOL latest = order > _taken;
  if (latest) {
    _taken = order;
    _latest = (__bridge id)image;
    MVWindow *window = _window;
    if (window) _stats.layer = [window takeImage:image] ? @"ok" : @"failed";
  }
  os_unfair_lock_unlock(&_taking);
  if (latest) [_stats shown];
  else [_stats dropped:1];
  return latest;
}

- (void)source:(id)from turns:(int)turns {
  atomic_fetch_add(&_shapes, 1);
  dispatch_async(dispatch_get_main_queue(), ^{
    self->_heard++;
    if (![self isCurrent:from]) return;
    self->_turns = turns;
    // at once: a phone's turn is read by a poll of its own, and on a still screen no picture may come after it
    [self sayShape];
    atomic_store(&self->_laidOut, self->_heard);
  });
}

- (void)source:(id)from needsKey:(int)failures {
  if ([self isCurrent:from]) [self say:@{@"op": @"needKey", @"consecutive": @(failures)}];
}

- (void)source:(id)from lost:(NSString *)why fatal:(BOOL)fatal {
  dispatch_async(dispatch_get_main_queue(), ^{
    if (![self isCurrent:from]) return;
    [self detach];
    [self say:@{@"op": @"lost",
                @"why": why,
                @"fatal": @(fatal)}];
  });
}

@end
