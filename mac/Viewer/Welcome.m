// The welcome, a page of the hub's room: the dragon's moment at its head, and under it from the first frame the three things
// a person does first, each ticked once it is done, wherever it was done. The step to do now is open and is done where it
// stands: a device started, a client added, a request copied, with no other page between them. The movie holds no button
// up. It stands in the first room a person sees with nothing in it, and never again by itself: Skip, a device or a place
// chosen take it away, and Help → Welcome plays it again over the room, whose device stays chosen behind it, as behind
// Tests and Help.
#import "FirstRun.h"
#import "HubPage.h"
#import "HubParts.h"
#import "HubPrompts.h"
#import "Wait.h"
#import "WelcomeParts.h"
#import "WelcomeStage.h"
#import "Words.h"

static const double kSide = 24, kBetween = 12, kStepsFrom = 24, kUnderStage = 0, kOverSteps = 24, kUnderHead = 4, kApart = 8, kWaitWide = 360;
// while the page shows, for a client added or removed anywhere
static const double kLookSeconds = 2;

@interface MVWelcomePage : NSView
@end

@implementation MVWelcomePage {
  __weak MVHub *_hub;
  MVWelcomeStage *_stage;
  MVStepper *_steps;
  /// The first step's: what the room's own button does, filled, and the other ways to a first device beside it.
  MVAccentButton *_first;
  NSButton *_other, *_phone, *_open, *_skip;
  NSStackView *_ways;
  MVWaitView *_starts;
  NSTextField *_failed;
  /// The second's and the third's, made as each opens.
  MVAccentButton *_clients;
  MVWelcomeClients *_found;
  MVWelcomeAsks *_asks;
  /// The clients as last heard, for a step that opens after.
  NSDictionary *_heard;
  /// The stage's height with a movie, and with none.
  NSLayoutConstraint *_tall, *_low;
  NSString *_otherKind;
  NSTimer *_look;
}

- (instancetype)initWithHub:(MVHub *)hub {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _hub = hub;
    _stage = [MVWelcomeStage new];
    [self makeWays];
    _clients = MVPlaceBegin(@"Open AI Clients", @"welcomeClients", self, @selector(chose:));
    _skip = MVPlaceButton(@"Skip", @"welcomeSkip", self, @selector(skip:));
    // a person who came by a link knows nothing of it yet
    NSTextField *about = MVParagraph(@"Your simulators, emulators and phones in one window, for you and your AI client.", MVStyleBody);
    about.textColor = MVQuietColor();
    about.alignment = NSTextAlignmentCenter;
    _steps = MVNewStepper();
    NSTextField *head = MVText(@"Get Started", MVStyleTitle);
    // a way past the steps is no step: a line parts them
    NSStackView *column = MVPlaceColumn(@[_stage, about, head, _steps, MVSeparator(), MVPlaceRow([NSView new], @[_skip])], kBetween);
    // it is the welcome's own line, not the steps': the stage has room of its own under the word
    [column setCustomSpacing:kUnderStage afterView:_stage];
    [column setCustomSpacing:kOverSteps afterView:about];
    [column setCustomSpacing:kUnderHead afterView:head];
    [self hold:column];
  }
  return self;
}

- (void)makeWays {
  _first = MVPlaceBegin(@"New Simulator…", @"welcomeFirst", self, @selector(chose:));
  _other = MVPlaceButton(@"New Emulator…", @"welcomeOther", self, @selector(chose:));
  _phone = MVPlaceButton(@"Connect a Phone", @"welcomePhone", self, @selector(chose:));
  _open = MVPlaceButton(@"Open", @"welcomeOpen", self, @selector(chose:));
  NSStackView *acts = MVPageButtons(@[_first, _other, _phone]);
  _starts = [_hub startWait:MVNewWait(MVStyleCallout, kWaitWide)];
  // what a tool said of it, as it came
  _failed = MVParagraph(@"", MVStyleCallout);
  MVHoldContent(_failed);
  _failed.hidden = YES;
  _ways = MVPlaceColumn(@[acts, _starts, _failed], kApart);
}

/// In the room's middle, and in a short one from its top, scrolled: the dragon gives way first, made smaller as a whole,
/// as the steps are what a person came for.
- (void)hold:(NSStackView *)column {
  NSScrollView *scroll = [NSScrollView new];
  scroll.drawsBackground = NO;
  scroll.hasVerticalScroller = YES;
  scroll.autohidesScrollers = YES;
  scroll.automaticallyAdjustsContentInsets = NO;
  MVPageView *page = [MVPageView new];
  for (NSView *one in @[scroll, page, column]) one.translatesAutoresizingMaskIntoConstraints = NO;
  [page addSubview:column];
  scroll.documentView = page;
  [self addSubview:scroll];
  NSClipView *clip = scroll.contentView;
  NSLayoutConstraint *wide = [column.widthAnchor constraintEqualToConstant:MVWelcomeWide];
  wide.priority = NSLayoutPriorityDefaultHigh;
  NSLayoutConstraint *middle = [column.centerYAnchor constraintEqualToAnchor:page.centerYAnchor];
  middle.priority = NSLayoutPriorityDefaultLow;
  _tall = [_stage.heightAnchor constraintEqualToAnchor:_stage.widthAnchor multiplier:MVWelcomeTall / MVWelcomeWide];
  _low = [_stage.heightAnchor constraintEqualToConstant:MVWelcomeLow];
  _tall.priority = _low.priority = NSLayoutPriorityDefaultHigh - 2;
  [_stage setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationVertical];
  NSLayoutConstraint *room = [page.heightAnchor constraintEqualToAnchor:clip.heightAnchor];
  // over the stage's own height, and under that of any words or button: past those the page is the taller, and scrolls
  room.priority = NSLayoutPriorityDefaultHigh - 1;
  // a page not yet given its width has none, which a margin required there would break
  NSLayoutConstraint *margins = [column.widthAnchor constraintLessThanOrEqualToAnchor:page.widthAnchor constant:-2 * kSide];
  margins.priority = NSLayoutPriorityRequired - 1;
  [NSLayoutConstraint activateConstraints:@[
    [scroll.topAnchor constraintEqualToAnchor:self.safeAreaLayoutGuide.topAnchor],
    [scroll.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
    [scroll.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
    [scroll.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
    [page.topAnchor constraintEqualToAnchor:clip.topAnchor],
    [page.leadingAnchor constraintEqualToAnchor:clip.leadingAnchor],
    [page.trailingAnchor constraintEqualToAnchor:clip.trailingAnchor],
    [page.heightAnchor constraintGreaterThanOrEqualToAnchor:clip.heightAnchor],
    room,
    wide,
    margins,
    middle,
    _tall,
    [column.centerXAnchor constraintEqualToAnchor:page.centerXAnchor],
    [column.topAnchor constraintGreaterThanOrEqualToAnchor:page.topAnchor
                                                  constant:kSide],
    [column.bottomAnchor constraintLessThanOrEqualToAnchor:page.bottomAnchor
                                                  constant:-kSide],
  ]];
}

/// The steps, ticked, and the one to do now open: its buttons stand in it, and Return is the filled one's.
- (void)tick {
  [self keepKeyboardOver:^{
    [self draw];
  }];
}

/// A step done, or a client added, takes its button with it: the keyboard goes on to what is next to press. Where the button
/// stays, in a row made again as another step's words changed, it has the keyboard back.
- (void)keepKeyboardOver:(void (^)(void))change {
  NSResponder *held = self.window.firstResponder;
  NSView *view = [held isKindOfClass:NSView.class] && [(NSView *)held isDescendantOf:_steps] ? (NSView *)held : nil;
  change();
  BOOL stands = view.window && !view.isHiddenOrHasHiddenAncestor;
  if (view && !stands && self.main) [self.window makeFirstResponder:self.main];
  else if (stands && self.window.firstResponder != held) [self.window makeFirstResponder:held];
}

/// The filled button of the step open, or the Stop of what starts in it.
- (nullable NSButton *)main {
  for (NSButton *one in @[_first, _starts.stop, _found.main ?: _first, _asks.main ?: _first])
    if (one.window && !one.isHiddenOrHasHiddenAncestor) return one;
  return nil;
}

- (void)draw {
  MVHub *hub = _hub;
  NSMutableArray<NSDictionary *> *items = [hub.startedItems mutableCopy];
  NSUInteger now = [[items valueForKey:@"state"] indexOfObject:@"now"];
  _skip.title = MVWord(now == NSNotFound ? @"Close" : @"Skip");
  // with all of it done, the requests stay open: they are what a person comes back for
  NSUInteger open = now == NSNotFound ? items.count - 1 : now;
  NSMutableDictionary *opened = [items[open] mutableCopy];
  if (open == 0) [self nameWays];
  opened[@"below"] = open == 0 ? _ways : open == 1 ? self.found.view
                                                   : self.asks.view;
  if (open == 2) opened[@"detail"] = [self asksSaid];
  items[open] = opened;
  NSDictionary *runs = open == 0 ? nil : hub.runsNow;
  if (runs) {
    NSMutableDictionary *first = [items[0] mutableCopy];
    first[@"detail"] = MVDeviceRow(runs).title;
    first[@"end"] = _open;
    items[0] = first;
  }
  _first.keyEquivalent = open == 0 && !_first.hidden ? @"\r" : @"";
  _clients.accessibilityHelp = items[1][@"detail"];
  [_steps showItems:items];
}

- (void)nameWays {
  MVHub *hub = _hub;
  NSString *title = hub.primaryTitle, *starting = hub.startingSaid;
  if (![_first.title isEqual:title]) _first.title = title;
  _first.accessibilityHelp = MVWord(@"Pick a device and see your app in action.");
  _otherKind = hub.otherDeviceKind;
  _other.hidden = !_otherKind;
  if (_otherKind) {
    NSString *other = MVWord([_otherKind isEqual:@"emulator"] ? @"New Emulator…" : @"New Simulator…");
    if (![_other.title isEqual:other]) _other.title = other;
  }
  _phone.hidden = hub.primaryConnects;
  _first.superview.hidden = starting != nil;
  if (starting) {
    _starts.words = starting;
    _starts.since = hub.startingSince;
    _starts.stop.hidden = !hub.canStopStart;
    [self say:nil];
  }
  _starts.hidden = !starting;
}

- (MVWelcomeClients *)found {
  if (_found) return _found;
  _found = [[MVWelcomeClients alloc] initWithRest:_clients];
  if (_heard) [_found show:_heard];
  return _found;
}

- (MVWelcomeAsks *)asks {
  if (!_asks) _asks = [MVWelcomeAsks new];
  [_asks fill:[[MVFilled alloc] initWithDevice:_hub.runsNow app:MVFrontApp()]];
  return _asks;
}

/// A client added has it only once it starts anew: said by its name where that is one, before what to do with a request.
- (NSString *)asksSaid {
  NSMutableArray<NSString *> *waits = [NSMutableArray array];
  for (NSDictionary *row in _heard[@"rows"])
    if ([row[@"state"] isEqual:@"added"]) [waits addObject:MVSaid(@{@"en": row[@"name"], @"tr": row[@"tr"] ?: row[@"name"]})];
  if (!waits.count) return MVWord(@"Copy one, and paste it into your AI client.");
  return waits.count > 1 ? MVWord(@"Restart the clients you added, then paste one of these into one of them.") : MVFormat(@"Restart %@, then paste one of these into it.", waits);
}

/// What the parent says of the clients, a change made here among it.
- (void)hear:(NSDictionary *)message {
  // the sample app's run is step three's alone, whichever step stands
  if (message[@"run"]) return [_asks heardRun:message[@"run"]];
  if (message[@"rows"]) _heard = message;
  [self keepKeyboardOver:^{
    [self->_found show:message];
    [self draw];
  }];
}

/// Why a device did not start, under the buttons that are back.
- (void)say:(nullable NSString *)failed {
  _failed.stringValue = failed ?: @"";
  _failed.hidden = !failed.length;
}

- (void)chose:(NSButton *)sender {
  [self say:nil];
  if (sender == _other) {
    if ([_otherKind isEqual:_hub.otherDeviceKind]) [_hub welcomeChose:_otherKind];
    return;
  }
  NSString *step = @{@"welcomeFirst": @"first", @"welcomePhone": @"Connect a Phone", @"welcomeClients": @"AI Clients", @"welcomeOpen": @"open"}[sender.identifier];
  if (step) [_hub welcomeChose:step];
}

- (void)skip:(id)sender {
  [_hub skipWelcome:sender];
}

/// It plays from its start each time it comes into the room, and stops as it goes: the room puts a page in a pass after
/// it chose it, so the page plays once it stands there.
- (void)stand {
  [_stage begin];
  (_stage.low ? _tall : _low).active = NO;
  (_stage.low ? _low : _tall).active = YES;
  MVSlideIn(_steps, kStepsFrom);
  if (_look) return;
  MVAskClients(@"list", @{});
  _look = [NSTimer scheduledTimerWithTimeInterval:kLookSeconds
                                          repeats:YES
                                            block:^(__unused NSTimer *timer) {
                                              MVAskClients(@"list", @{});
                                            }];
}

- (void)leave {
  [_stage end];
  [_look invalidate];
  _look = nil;
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  if (self.window && !self.hidden) [self stand];
}

- (void)viewDidUnhide {
  [super viewDidUnhide];
  if (self.window) [self stand];
}

- (void)viewDidHide {
  [super viewDidHide];
  [self leave];
}

- (void)viewWillMoveToWindow:(NSWindow *)window {
  [super viewWillMoveToWindow:window];
  if (!window) [self leave];
}
@end

@implementation MVHub (Welcome)

- (void)welcomeOnce {
  _welcomeWaits = !MVFirstRunMet(@"welcomed");
}

- (void)welcomeIfWaiting {
  if (!_welcomeWaits) return;
  // a kind still being listed may yet list a device that runs
  if (!self.listWhole) return;
  // a pass after the list stands, its first show held up by nothing of the dragon's; until then nothing else takes the
  // room by itself
  __weak MVHub *weak = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    MVHub *hub = weak;
    if (!hub || !hub->_welcomeWaits) return;
    hub->_welcomeWaits = NO;
    if (!hub->_shown && !hub->_placeShown) [hub standWelcome];
  });
}

- (void)openWelcome:(id)sender {
  if (!_window.offscreen) MVPresent(_window, MVShowFocused);
  [self standWelcome];
}

/// A page of the room no row of the sidebar names: what is chosen stays behind it, as behind Tests and Help.
- (void)standWelcome {
  MVFirstRunMeet(@"welcomed");
  if (!_welcome) _welcome = [[MVWelcomePage alloc] initWithHub:self];
  [self tickWelcome];
  // asked for again where it stands: it plays again
  if (_placeShown == _welcome) [(MVWelcomePage *)_welcome stand];
  else {
    MVPlace *place = [MVPlace new];
    place.title = MVWord(@"Welcome");
    place.view = _welcome;
    [self choosePlace:place];
  }
}

- (void)tickWelcome {
  [(MVWelcomePage *)_welcome tick];
}

- (nullable NSView *)welcomePage {
  return _placeShown == _welcome ? _welcome : nil;
}

/// The room as it would be with no welcome: the device chosen behind it, or the first that runs, or its own button.
- (void)leaveWelcome {
  if (_placeShown == _welcome) [self showDevice:_shown ?: [self firstRunning]];
}

/// What a person's step gave stands behind the welcome, which stays for the next step.
- (void)standBehind:(NSDictionary *)device {
  _shown = _lastDevice = device;
  [self markChosenScrolling:NO];
  [self tickWelcome];
}

- (void)welcomeHeard:(NSDictionary *)message {
  if (!self.welcomePage) return;
  [self heardClients:message];
  [(MVWelcomePage *)_welcome hear:message];
}

- (void)welcomeFailed:(NSString *)said {
  if (self.welcomePage) [(MVWelcomePage *)_welcome say:said];
}

- (void)skipWelcome:(id)sender {
  [self leaveWelcome];
}

- (void)welcomeChose:(NSString *)step {
  // a person clicked: the hub takes the keyboard the one way a window here does
  if (!_window.offscreen) MVPresent(_window, MVShowFocused);
  BOOL first = [step isEqual:@"first"];
  NSDictionary *lean = first ? [self leanToStart] : nil;
  if (lean) {
    [self start:lean];
    return [self standBehind:lean];
  }
  NSString *kind = first ? self.newDeviceKind : [@[@"simulator", @"emulator"] containsObject:step] ? step
                                                                                                   : nil;
  if (kind) return [self ask:kind];
  if ([step isEqual:@"open"]) return [self showDevice:self.runsNow];
  [self leaveWelcome];
  [self goTo:first ? @"Connect a Phone" : step];
}

@end
