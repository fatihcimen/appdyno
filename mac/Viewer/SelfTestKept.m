// A device left in the hub's room is kept ready: chosen again, it stands in the pass of the choice, live, and the window
// asks the parent for nothing; what it was told meanwhile takes nothing from the device that stands.
#import "HubParts.h"
#import "SelfTest.h"
#import "StageParts.h"

/// A source that hears what its stage tells it, and gives nothing of its own.
@interface MVKeptSource : NSObject <MVSource>
@property(nonatomic) NSMutableArray<NSNumber *> *hides;
@end

@implementation MVKeptSource
- (instancetype)initWithOptions:(NSDictionary *)options sink:(id<MVSink>)sink {
  if ((self = [super init])) _hides = [NSMutableArray array];
  return self;
}
- (void)start {
}
- (void)stop {
}
- (void)setHidden:(BOOL)hidden {
  [_hides addObject:@(hidden)];
}
@end

/// A phone's stream, as its stage knows one: it records, and moves again from a keyframe once it is shown.
@interface MVKeptStream : MVKeptSource
@end

@implementation MVKeptStream
- (void)startRecording:(NSString *)file {
}
@end

static NSDictionary *device(NSString *serial) {
  return @{@"id": serial, @"serial": serial, @"name": serial, @"kind": @"emulator", @"state": @"running", @"platform": @"android"};
}

static BOOL dimmed(MVWindow *window) {
  return ![[[window valueForKey:@"_layers"] valueForKey:@"_dim"] isHidden];
}

static NSView *rootOf(MVWindow *window) {
  return [window valueForKey:@"_root"];
}

static MVWindow *windowOf(MVApp *app, NSString *serial) {
  return [[app stageNamed:serial] valueForKey:@"_window"];
}

static BOOL hidden(MVKeptSource *source) {
  return source.hides.lastObject.boolValue;
}

/// A picture from the source, as its decoder or its surface gives one.
static void pictureFrom(MVStage *stage, MVKeptSource *source) {
  CVPixelBufferRef picture = NULL;
  CVPixelBufferCreate(NULL, 108, 240, kCVPixelFormatType_32BGRA, (__bridge CFDictionaryRef) @{(id)kCVPixelBufferIOSurfacePropertiesKey: @{}}, &picture);
  [stage source:source image:picture];
  CVBufferRelease(picture);
  MVPump(0.2);
}

/// The parent's stream of `serial` as it attaches, on its side of a pair where one is asked, its first picture, and its
/// word that it is live.
static MVKeptSource *streamedOn(MVApp *app, NSString *serial, Class kind, NSString *_Nullable side) {
  NSMutableDictionary *look = [@{@"frame": @{@"platform": @"android"},
                                 @"controls": @[@"back", @"home"]} mutableCopy];
  look[@"pair"] = side;
  [app receive:@{@"op": @"attach",
                 @"stage": serial,
                 @"title": serial,
                 @"source": @{@"kind": @"pixels", @"file": @"/nonexistent"},
                 @"look": look}];
  MVPump(0.2);
  MVStage *stage = [app stageNamed:serial];
  // the missing file's source has gone: one that only hears what it is told stands in its place
  MVKeptSource *source = [[kind alloc] initWithOptions:@{} sink:stage];
  [stage setValue:source forKey:@"_source"];
  [stage source:source size:CGSizeMake(108, 240) codec:@"h264"];
  pictureFrom(stage, source);
  [app receive:@{@"op": @"status", @"stage": serial, @"state": @"live"}];
  MVPump(0.05);
  return source;
}

static MVKeptSource *streamed(MVApp *app, NSString *serial) {
  return streamedOn(app, serial, MVKeptSource.class, nil);
}

/// What the window said of `serial`, op by op.
static NSArray<NSString *> *saidOf(NSArray<NSDictionary *> *said, NSString *serial) {
  return [[said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"stage == %@", serial]] valueForKey:@"op"];
}

static BOOL chose(NSArray<NSDictionary *> *said, NSString *serial) {
  return [said containsObject:@{@"op": @"hub", @"action": @"select", @"serial": serial}];
}

/// What a kept device is told meanwhile: a window seen again, a pane of its own, a question for a person.
static void checkTold(MVApp *app, MVHub *hub, NSMutableArray<NSDictionary *> *said, MVKeptSource *b) {
  NSView *room = hub.room;
  MVStage *second = [app stageNamed:@"kept-b"];
  MVWindow *a = windowOf(app, @"kept-a"), *bWindow = windowOf(app, @"kept-b");
  // what a window in the room says as the hub's window is seen again, which reaches every window of the room
  [second setHidden:NO];
  MVCheck(@"kept: a window seen again leaves a kept device's picture hidden", second.isKept && hidden(b), nil);
  MVInspectorSlot *slot = ((MVRoomView *)room).slot;
  BOOL closed = slot.item.collapsed;
  // a recording begun on it by an agent asks for its Flow pane
  [bWindow showPane:MVPaneFlow];
  MVCheck(@"kept: a pane a kept device's window is asked for takes neither the Inspector nor opens it", slot.pane == a.inspector && slot.item.collapsed == closed,
          [NSString stringWithFormat:@"the slot holds the device that stands %d, opened %d", slot.pane == a.inspector, slot.item.collapsed != closed]);
  // a question on it while a goal stands, which a choice would end: the parent lets the device go with its question
  ((MVRoomView *)room).path = [NSView new];
  [said removeAllObjects];
  [app receive:@{@"op": @"approval", @"stage": @"kept-b", @"id": @"q1", @"name": @"tap", @"device": @"kept-b"}];
  MVPump(0.1);
  ((MVRoomView *)room).path = nil;
  MVCheck(@"kept: with a goal standing, a question on a kept device takes nothing from the room, and no sheet stands for it", second.isKept && rootOf(a).superview == room && !room.window.attachedSheet && !chose(said, @"kept-b"), nil);
  // a request for a person: brought forward as a click on its row would, its bar with it
  [app receive:@{@"op": @"banner", @"stage": @"kept-b", @"id": @"r1", @"text": @"Sign in"}];
  MVPump(0.1);
  MVCheck(@"kept: a request for a person on a kept device brings it forward, with its bar, and keeps the one it leaves", !second.isKept && rootOf(bWindow).superview == room && room.window.toolbar == [bWindow valueForKey:@"_toolbar"] && [app stageNamed:@"kept-a"].isKept && chose(said, @"kept-b"),
          [[said valueForKey:@"op"] componentsJoinedByString:@"|"]);
  [app receive:@{@"op": @"banner", @"stage": @"kept-b"}];
  // a window another process asked for on a kept device, as `mirror open` asks: the hub's brings it forward
  [app receive:@{@"op": @"raise", @"stage": @"kept-a"}];
  MVPump(0.1);
  BOOL raised = rootOf(a).superview == room && second.isKept;
  [app receive:@{@"op": @"raise", @"stage": @"kept-b"}];
  MVPump(0.1);
  MVCheck(@"kept: a window asked for on a kept device brings it forward", raised && rootOf(bWindow).superview == room && [app stageNamed:@"kept-a"].isKept, nil);
}

/// A device chosen away from as its Device pane's rows come: none come while it is away, a moment with its Inspector
/// hidden in the room or past the Inspector's going, and chosen again it stands with them all, as the parent read the
/// device meanwhile. Its last row's button, Text Message's Send, says how far they came: a field is no control a find
/// returns.
static void checkRowsWait(MVApp *app, MVHub *hub) {
  for (NSArray *round in @[@[@"kept-b", @"kept-a", @0.2], @[@"kept-a", @"kept-b", @1.0]]) {
    NSString *serial = round[0], *other = round[1];
    double away = [round[2] doubleValue];
    [hub choose:serial];
    MVPump(0.1);
    MVWindow *window = windowOf(app, serial);
    [window showPane:MVPaneDevice];
    MVDevicePane *pane = window.inspector.device;
    // its first rows, and the other device chosen while the rest are to come
    for (int pass = 0; pass < 2000 && ![[pane valueForKey:@"_steps"] integerValue]; pass++) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.001, false);
    NSInteger steps = [[pane valueForKey:@"_steps"] integerValue];
    BOOL midway = steps == 1 && !MVFindControl(pane, @"sms:send").window;
    NSDate *left = NSDate.date;
    [hub choose:other];
    MVPump(away);
    // its Inspector goes half a second after it, and a pass each for its panes: on a hosted Mac the moment itself took that
    // long, and an Inspector gone in its time read as rows that came
    BOOL due = -left.timeIntervalSinceNow >= 0.5;
    if (away > 0.5)
      MVPumpUntil(5, ^BOOL {
        return pane.window == nil;
      });
    BOOL gone = pane.window == nil;
    BOOL waited = [[pane valueForKey:@"_steps"] integerValue] == steps && !MVFindControl(pane, @"sms:send").window && (away > 0.5 ? gone : !gone || due);
    // what the parent read of it meanwhile
    NSArray *read = @[@{@"name": @"dark_mode",
                        @"value": @"on",
                        @"on": @YES}];
    [pane show:@{@"op": @"answer",
                 @"name": @"device",
                 @"platform": @"android",
                 @"read": @YES,
                 @"conditions": read}];
    [hub choose:serial];
    MVPumpUntil(3, ^BOOL {
      return ![pane valueForKey:@"_later"] && !MVPassesDue();
    });
    NSButton *dark = MVFindControl(pane, @"condition:dark_mode");
    BOOL whole = MVFindControl(pane, @"sms:send").window && dark.window && dark.state == NSControlStateValueOn && [[pane shown:@"dark_mode"] isEqual:@"on"];
    MVCheck([NSString stringWithFormat:@"kept: a device chosen away from as its Device pane's rows come, %@, adds none meanwhile, and chosen again stands with them all, as the device reads", away > 0.5 ? @"past its Inspector's going" : @"for a moment"], midway && waited && whole,
            [NSString stringWithFormat:@"midway %d (%ld passes), waited %d (its Inspector gone %d), whole %d (Send %d, Dark Mode %@), in a window %d", midway, (long)steps, waited, gone, whole, MVFindControl(pane, @"sms:send").window != nil, [pane shown:@"dark_mode"], pane.window != nil]);
  }
}

/// A device left, chosen again and left again at once: its Inspector goes half a second after the last time, not as the
/// wait of the first ends, which is in the passes of the next device's choice.
static void checkLeftTwice(MVApp *app, MVHub *hub) {
  MVInspector *inspector = windowOf(app, @"kept-b").inspector;
  [hub choose:@"kept-b"];
  MVPump(0.1);
  [hub choose:@"kept-a"];
  MVPump(0.3);
  [hub choose:@"kept-b"];
  double left = MVNowMs();
  [hub choose:@"kept-a"];
  BOOL went = MVPumpUntil(5, ^BOOL {
    return inspector.window == nil;
  });
  double after = MVNowMs() - left;
  MVCheck(@"kept: a device left, chosen again and left again has its Inspector until half a second after the last", went && after >= 500, [NSString stringWithFormat:@"gone %d, after %.0f ms", went, after]);
}

/// A device left while its stream opened: it comes kept, and chosen it stands as one kept after it was shown.
static void checkFromStart(MVApp *app, MVHub *hub) {
  NSView *room = hub.room;
  MVWindow *b = windowOf(app, @"kept-b");
  MVKeptSource *c = streamed(app, @"kept-c");
  MVWindow *cWindow = windowOf(app, @"kept-c");
  MVCheck(@"kept: a device left while its stream opened comes kept, its picture hidden, and takes neither the room nor the bar", [app stageNamed:@"kept-c"].isKept && hidden(c) && rootOf(cWindow).superview != room && room.window.toolbar == [b valueForKey:@"_toolbar"],
          [NSString stringWithFormat:@"kept %d, hidden %d, in the room %d", [app stageNamed:@"kept-c"].isKept, hidden(c), rootOf(cWindow).superview == room]);
  [hub choose:@"kept-c"];
  MVCheck(@"kept: one that came kept stands as it is chosen, with its bar", rootOf(cWindow).superview == room && !hidden(c) && room.window.toolbar == [cWindow valueForKey:@"_toolbar"], nil);
  // the parent ends one it keeps no more: it goes, and what stands stays as it is
  [app receive:@{@"op": @"quit", @"stage": @"kept-a"}];
  MVPump(0.1);
  MVCheck(@"kept: one the parent ends goes, and leaves the device that stands as it was", ![app stageNamed:@"kept-a"] && rootOf(cWindow).superview == room && room.window.toolbar == [cWindow valueForKey:@"_toolbar"], nil);
}

/// A phone chosen again: its picture is from before it was left until the keyframe its showing asks for, so it stands
/// dimmed, and the parent hears it stands once the next picture came.
static void checkPhone(MVApp *app, MVHub *hub, NSMutableArray<NSDictionary *> *said) {
  MVKeptSource *d = streamedOn(app, @"kept-d", MVKeptStream.class, nil);
  MVStage *stage = [app stageNamed:@"kept-d"];
  MVWindow *window = windowOf(app, @"kept-d");
  [said removeAllObjects];
  [hub choose:@"kept-d"];
  MVPump(0.1);
  BOOL waited = dimmed(window) && !hidden(d) && ![saidOf(said, @"kept-d") containsObject:@"first"];
  // a status said again meanwhile leaves the stale picture dimmed
  [app receive:@{@"op": @"status", @"stage": @"kept-d", @"state": @"live"}];
  MVPump(0.05);
  waited = waited && dimmed(window);
  pictureFrom(stage, d);
  MVCheck(@"kept: a phone chosen again stands dimmed until its next picture, and says it stands once that came", waited && !dimmed(window) && [saidOf(said, @"kept-d") containsObject:@"first"],
          [NSString stringWithFormat:@"waited dimmed %d, dimmed after %d: %@", waited, dimmed(window), [saidOf(said, @"kept-d") componentsJoinedByString:@"|"]]);
}

/// A stream that stopped of itself goes with its stage, and the room says why where the device stood, with a Try Again
/// that asks for it anew; one kept that stops leaves the room as it was.
static void checkStopped(MVApp *app, MVHub *hub, NSMutableArray<NSDictionary *> *said) {
  NSTextField *about = [hub valueForKey:@"_about"];
  NSButton *again = [hub valueForKey:@"_again"];
  NSString *before = about.stringValue;
  NSDictionary *stopped = @{@"op": @"status", @"state": @"stopped", @"title": @"Stopped", @"fix": @"another tool holds UI automation"};
  NSMutableDictionary *kept = [stopped mutableCopy], *standing = [stopped mutableCopy];
  kept[@"stage"] = @"kept-b";
  standing[@"stage"] = @"kept-d";
  [app receive:kept];
  [app receive:@{@"op": @"quit", @"stage": @"kept-b"}];
  MVPump(0.1);
  MVCheck(@"stopped: a kept device that stops goes, and the room says nothing of it", ![app stageNamed:@"kept-b"] && again.hidden && [about.stringValue isEqual:before], about.stringValue);
  [app receive:standing];
  [app receive:@{@"op": @"quit", @"stage": @"kept-d"}];
  MVPump(0.1);
  [said removeAllObjects];
  [again performClick:nil];
  MVCheck(@"stopped: the device that stands stops by itself, and the room says why with a Try Again that asks for it anew",
          ![app stageNamed:@"kept-d"] && !again.hidden && [about.stringValue containsString:@"another tool holds UI automation"] && [said containsObject:@{@"op": @"control", @"name": @"reconnect", @"stage": @"kept-d"}],
          [NSString stringWithFormat:@"%@, Try Again shown %d: %@", about.stringValue, !again.hidden, said]);
}

/// Two shown side by side take seconds to open, and a person who chose a third meanwhile left them: the first of the two
/// came into the room all the same, took the choice, and left the third out of sight with nothing said.
static void checkPairLeft(MVApp *app, MVHub *hub) {
  NSView *room = hub.room;
  [hub choose:@"kept-a"];
  streamed(app, @"kept-a");
  [hub pairWith:device(@"kept-b")];
  [hub choose:@"kept-c"];
  [app receive:@{@"op": @"quit", @"stage": @"kept-a"}];
  MVKeptSource *late = streamedOn(app, @"kept-a", MVKeptSource.class, @"left");
  BOOL out = [app stageNamed:@"kept-a"].isKept && hidden(late) && rootOf(windowOf(app, @"kept-a")).superview != room;
  MVCheck(@"pair: a device chosen while two open side by side is the one that stands, and the two that come late stay out", out && [hub.chosenSerial isEqual:@"kept-c"] && rootOf(windowOf(app, @"kept-c")).superview == room, [NSString stringWithFormat:@"kept out %d, chosen %@", out, hub.chosenSerial]);
  [app receive:@{@"op": @"quit", @"stage": @"kept-a"}];
  // asked for again and waited for, both stand
  [hub pairWith:device(@"kept-b")];
  [app receive:@{@"op": @"quit", @"stage": @"kept-c"}];
  streamedOn(app, @"kept-c", MVKeptSource.class, @"left");
  streamedOn(app, @"kept-b", MVKeptSource.class, @"right");
  MVCheck(@"pair: two shown side by side and waited for both stand, the second one's bar up", rootOf(windowOf(app, @"kept-c")).superview == room && rootOf(windowOf(app, @"kept-b")).superview == room && [hub.chosenSerial isEqual:@"kept-b"], hub.chosenSerial);
}

void MVCheckKept(void) {
  NSMenu *menu = NSApp.mainMenu;
  MVApp *app = [[MVApp alloc] initWithWindow:YES];
  [app setBehind:YES];
  [app openHub:NO];
  MVHub *hub = [app valueForKey:@"_hub"];
  MVPumpUntilOpen(hub);
  NSView *room = hub.room;
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  [app receive:@{@"op": @"hub",
                 @"devices": @[device(@"kept-a"), device(@"kept-b"), device(@"kept-c"), device(@"kept-d")],
                 @"kinds": @[@{@"kind": @"emulator"}]}];
  MVPump(0.2);
  // the window chose the first by itself; its stream comes, then the second is chosen and its stream comes
  MVKeptSource *a = streamed(app, @"kept-a");
  [hub choose:@"kept-b"];
  MVKeptSource *b = streamed(app, @"kept-b");
  MVStage *first = [app stageNamed:@"kept-a"], *second = [app stageNamed:@"kept-b"];
  MVWindow *aWindow = windowOf(app, @"kept-a"), *bWindow = windowOf(app, @"kept-b");
  MVCheck(@"kept: a device left keeps its stage out of the room, its picture hidden", first.isKept && rootOf(aWindow).superview != room && hidden(a), nil);

  [said removeAllObjects];
  double began = MVNowMs();
  [hub choose:@"kept-a"];
  double took = MVNowMs() - began;
  BOOL stands = rootOf(aWindow).superview == room && !first.isKept && !hidden(a) && room.window.toolbar == [aWindow valueForKey:@"_toolbar"];
  BOOL left = second.isKept && rootOf(bWindow).superview != room && hidden(b);
  MVCheck(@"kept: chosen again, it stands in the pass of the choice, live and with its bar, and the device left is kept",
          stands && left && !dimmed(aWindow), [NSString stringWithFormat:@"stands %d, the one left kept %d, in %.1f ms", stands, left, took]);
  NSArray<NSString *> *ofIt = saidOf(said, @"kept-a");
  MVCheck(@"kept: chosen again, the window tells the parent its choice and that a picture stands, and nothing else of it",
          chose(said, @"kept-a") && [ofIt containsObject:@"first"] && ![ofIt containsObject:@"closed"] && ![ofIt containsObject:@"lost"], [ofIt componentsJoinedByString:@"|"]);
  checkRowsWait(app, hub);
  checkLeftTwice(app, hub);
  checkTold(app, hub, said, b);
  checkFromStart(app, hub);
  checkPhone(app, hub, said);
  checkStopped(app, hub, said);
  checkPairLeft(app, hub);
  for (NSString *serial in @[@"kept-a", @"kept-b", @"kept-c", @"kept-d"]) [app receive:@{@"op": @"quit", @"stage": serial}];
  MVPump(0.2);
  MVTapEmits(nil);
  [MVStage keepStillsOf:@[]];
  [room.window orderOut:nil];
  NSApp.mainMenu = menu;
}
