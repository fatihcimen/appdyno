// Connect a Phone: stands where the hub has nothing to show, and later from the sidebar's + and its section of phones. It
// holds the phone's current step, moved on by what the parent reads of the phone, and under it all of them from the start,
// by their names. Nothing here is a gate: where the Mac cannot see a step done, a person says so by a word, and every other
// part of the hub stays open meanwhile.
#import "HubPage.h"
#import "Inspector.h"
#import "Place.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"

// while this place shows; nothing looks at a phone while it does not
static const double kLookSeconds = 3;
static const double kPictureWide = 216, kPictureTall = 196, kGroundInset = 12, kGroundRound = 10, kBesides = 24, kSlideFrom = 14, kLookingWide = 300, kKindsWide = 240;

/// What a phone of this maker calls a place, for the two steps that differ.
static NSString *placeOn(NSString *step, NSString *maker) {
  BOOL building = [step isEqual:@"developer-options"];
  NSDictionary *known = building ? @{@"samsung": @"Settings, About phone, Software information, Build number", @"xiaomi": @"Settings, About phone, OS version", @"google": @"Settings, About phone, Build number"} : @{@"samsung": @"Settings, Developer options", @"xiaomi": @"Settings, Additional settings, Developer options", @"google": @"Settings, System, Developer options"};
  return known[maker] ?: building ? @"Settings, About phone, Build number. On some phones it is under Software information."
                                  : @"Settings, Developer options. On some phones it is under System.";
}

/// A step's title, its one sentence, where it is on the phone, and what is said when that is not enough.
static NSArray<NSString *> *wordsOf(NSString *step, NSString *maker) {
  NSString *menu = @"Settings, Additional settings, Developer options";
  NSDictionary<NSString *, NSArray<NSString *> *> *all = @{
    @"get-adb": @[@"Get adb", @"This Mac talks to an Android phone through adb, which comes from Google under its own terms.", @"", @""],
    @"developer-options": @[@"Turn on Developer options", [maker isEqual:@"xiaomi"] ? @"Tap OS version seven times." : @"Tap Build number seven times.", placeOn(step, maker), @""],
    @"usb-debugging": @[@"Turn on USB debugging", @"Find it in Developer options, and turn it on.", placeOn(step, maker), @""],
    @"allow": @[@"Allow USB debugging", @"On the phone, tick Always allow, then tap Allow.", @"", @"If the screen is dark, wake and unlock it: this Mac cannot see that, and the question waits there."],
    @"xiaomi-security": @[@"Turn on USB debugging (Security settings)", @"It lets Appdyno touch the screen.", menu, @""],
    @"xiaomi-install": @[@"Turn on Install via USB", @"It lets Appdyno put its helper app on the phone.", menu, @""],
    @"get-xcode": @[@"Get Xcode", @"Install Xcode from the App Store, and open it once.", @"", @""],
    @"trust": @[@"Trust this Mac", @"Unlock the phone, tap Trust, then enter your passcode.", @"", @"If nothing asks, unplug the phone and plug it in again while it is unlocked."],
    @"developer-mode": @[@"Turn on Developer Mode", @"Your phone restarts when you turn this on.", @"Settings, Privacy & Security, Developer Mode.", @"After it restarts, unlock it and tap Turn On."],
    @"signing": @[@"Sign the Helper App", @"Appdyno signs its helper app with your team, from Xcode's accounts.", @"Xcode, Settings, Accounts, then Build Helper App below.", @"With more than one team, choose it below."],
    @"trust-developer": @[@"Trust the Developer", @"The phone runs a free team's helper app only once you trust it.", @"Settings, General, VPN & Device Management, the developer, Trust.", @"A paid team's helper app needs nothing here."],
  };
  return all[step] ?: @[@"Plug in your phone", @"Use a cable that carries data.", @"", @"Nothing shows on this Mac yet. A cable that only charges shows nothing, so try another one."];
}

/// What a step's picture is drawn on: flat, a little off the page's own.
@interface MVPictureGround : NSView
@end

@implementation MVPictureGround
- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVGroupColor().CGColor;
}
@end

@implementation MVConnectPane {
  MVStepPicture *_picture;
  NSTextField *_title, *_say, *_where, *_more;
  NSButton *_terms, *_back, *_toClients, *_detailsOfGet;
  MVAccentButton *_get, *_next, *_open;
  NSStackView *_body, *_termsLine;
  MVStepper *_ticks;
  /// Whose steps are listed before a phone is seen, which says it itself; and the kind chosen, or last seen.
  MVSegments *_kinds;
  NSString *_hand;
  NSView *_path, *_ways;
  NSView *_gotCard;
  NSTextField *_gotText;
  MVRunnerCard *_runner;
  /// While no phone is seen: a person plugs one in, and the place says it looks.
  MVWaitView *_looking;
  MVWifiCard *_wifi;
  NSMutableSet<NSString *> *_passed, *_unready;
  NSDictionary *_guide;
  NSString *_shownStep;
  NSMutableString *_got;
  BOOL _getting;
  NSTimer *_timer;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _passed = [NSMutableSet set];
    _unready = [NSMutableSet set];
    NSView *head = MVPageHead(@"Connect a Phone", @"Plug it in, and this window takes you through the rest.");
    _ways = [self otherWays];
    _wifi = [MVWifiCard new];
    _runner = [MVRunnerCard new];
    NSStackView *column = MVPlaceColumn(@[head, [self step], [self path], _runner.view, _wifi.view, _ways], MVPageApart);
    [column setCustomSpacing:16 afterView:head];
    NSScrollView *page = MVPlacePage(column);
    page.frame = self.bounds;
    page.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self addSubview:page];
    [self drawStep];
  }
  return self;
}

/// The step a person is at: what to do, in words beside a picture of it.
- (NSView *)step {
  _picture = [MVStepPicture new];
  NSView *ground = [MVPictureGround new];
  ground.wantsLayer = YES;
  ground.layer.cornerRadius = kGroundRound;
  ground.layer.cornerCurve = kCACornerCurveContinuous;
  _title = MVParagraph(@"", MVStyleTitle);
  _say = MVParagraph(@"", MVStyleBody);
  _where = MVParagraph(@"", MVStyleCallout);
  _more = MVParagraph(@"", MVStyleNote);
  _terms = MVPlaceButton(@"Read Google's Terms", @"terms", self, @selector(readTerms:));
  _get = MVPlacePrimary(@"Accept and Get adb", @"getAdb", self, @selector(getAdb:));
  _detailsOfGet = MVPlaceButton(@"Show Details", @"adbDetails", self, @selector(toggleGot:));
  _back = MVPlaceButton(@"Back", @"stepBack", self, @selector(stepBack:));
  _next = MVPlacePrimary(@"Next", @"stepNext", self, @selector(stepNext:));
  _open = MVPlacePrimary(@"Open", @"openPhone", self, @selector(openPhone:));
  _toClients = MVPlaceButton(@"Open AI Clients", @"toClients", self, @selector(toClients:));
  NSStackView *buttons = [NSStackView stackViewWithViews:@[_next, _back, _get, _detailsOfGet, _open, _toClients]];
  buttons.spacing = 8;
  _termsLine = [NSStackView stackViewWithViews:@[_terms]];
  _gotText = MVCodeText(@"");
  _gotCard = MVCard(_gotText, 8);
  _gotCard.hidden = YES;
  _looking = MVNewWait(MVStyleNote, kLookingWide);
  _looking.words = MVWord(@"Looking for a phone…");
  _body = MVPlaceColumn(@[_title, _say, _where, _more, _looking, buttons, _termsLine, _gotCard], 6);
  [_body setCustomSpacing:12 afterView:_more];
  NSView *all = [NSView new];
  for (NSView *part in @[ground, _picture, _body]) {
    part.translatesAutoresizingMaskIntoConstraints = NO;
    [all addSubview:part];
  }
  [NSLayoutConstraint activateConstraints:@[
    [ground.leadingAnchor constraintEqualToAnchor:all.leadingAnchor],
    [ground.topAnchor constraintEqualToAnchor:all.topAnchor],
    [ground.bottomAnchor constraintLessThanOrEqualToAnchor:all.bottomAnchor],
    [ground.widthAnchor constraintEqualToConstant:kPictureWide + 2 * kGroundInset],
    [ground.heightAnchor constraintEqualToConstant:kPictureTall + 2 * kGroundInset],
    [_picture.widthAnchor constraintEqualToConstant:kPictureWide],
    [_picture.heightAnchor constraintEqualToConstant:kPictureTall],
    [_picture.centerXAnchor constraintEqualToAnchor:ground.centerXAnchor],
    [_picture.centerYAnchor constraintEqualToAnchor:ground.centerYAnchor],
    [_body.leadingAnchor constraintEqualToAnchor:ground.trailingAnchor
                                        constant:kBesides],
    [_body.trailingAnchor constraintEqualToAnchor:all.trailingAnchor],
    [_body.topAnchor constraintGreaterThanOrEqualToAnchor:all.topAnchor],
    [_body.bottomAnchor constraintLessThanOrEqualToAnchor:all.bottomAnchor],
  ]];
  // beside the picture's middle, and as tall as the taller of the two
  NSLayoutConstraint *middle = [_body.centerYAnchor constraintEqualToAnchor:ground.centerYAnchor], *tight = [all.heightAnchor constraintEqualToConstant:0];
  middle.priority = NSLayoutPriorityDefaultHigh;
  tight.priority = NSLayoutPriorityDefaultLow;
  [NSLayoutConstraint activateConstraints:@[middle, tight]];
  return all;
}

- (NSView *)otherWays {
  return MVPageSection(@"No Phone?", @[MVParagraph(@"A simulator or an emulator needs none of this.", MVStyleBody), MVPageButtons(@[MVPlaceButton(@"New Simulator…", @"newSimulator", self, @selector(newSimulator:)), MVPlaceButton(@"New Emulator…", @"newEmulator", self, @selector(newEmulator:))])]);
}

/// Every step by its name, as a person asks first how much there is to do: before a phone is seen, of the kind they choose.
- (NSView *)path {
  _ticks = MVNewStepper();
  _kinds = [[MVSegments alloc] initWithNames:@[@"connect:ios", @"connect:android"] titles:@[@"iPhone", @"Android"]];
  _kinds.accessibilityLabel = MVWord(@"Kind of Phone");
  __weak MVConnectPane *weak = self;
  _kinds.onChoose = ^(NSInteger at) {
    [weak choseKind:at ? @"android" : @"ios"];
  };
  [_kinds.widthAnchor constraintEqualToConstant:kKindsWide].active = YES;
  _path = MVPlaceColumn(@[MVPageButtons(@[_kinds]), _ticks], 8);
  return _path;
}

- (void)choseKind:(NSString *)hand {
  _hand = hand;
  [self drawLists];
}

- (void)viewDidMoveToWindow {
  [_timer invalidate];
  _timer = nil;
  if (!self.window) return;
  MVAskClients(@"connect", @{@"fresh": @YES});
  __weak MVConnectPane *weak = self;
  _timer = [NSTimer scheduledTimerWithTimeInterval:kLookSeconds
                                           repeats:YES
                                             block:^(__unused NSTimer *timer) {
                                               if (weak) MVAskClients(@"connect", @{});
                                             }];
}

/// The first step left: what is done is done, and what the Mac cannot see waits only for a person's word.
- (nullable NSDictionary *)stepLeft {
  for (NSDictionary *step in _guide[@"steps"])
    if (![step[@"done"] boolValue] && ([step[@"sees"] boolValue] || ![_passed containsObject:step[@"id"]])) return step;
  return nil;
}

- (BOOL)phoneReady {
  return [_guide[@"ready"] boolValue] && ![self stepLeft];
}

- (void)show:(NSDictionary *)guide {
  _guide = guide;
  NSString *serial = guide[@"serial"];
  BOOL ready = [self phoneReady];
  if (serial && !ready) [_unready addObject:serial];
  [_wifi show:guide];
  [self drawStep];
  // what stood here unready and got ready is the phone a person just worked on: a phone that was ready all along waits to be chosen
  if (serial && ready && [_unready containsObject:serial]) {
    // the first opens: a second phone waits for its row
    [_unready removeAllObjects];
    if (self.onReady) self.onReady(serial);
  }
}

/// What stands in the step's place: a step, or what the phone itself said, or that it is ready.
- (NSArray *)current {
  NSDictionary *need = _guide[@"needWords"];
  NSString *maker = _guide[@"maker"];
  if (need) return @[_guide[@"need"], @[need[@"title"], need[@"fix"], @"", @""]];
  // a phone's name is its own: the sentence is said here, and passes through what says the rest as it is
  if ([self phoneReady]) return @[@"ready", @[MVFormat(@"%@ is ready", @[_guide[@"name"] ?: MVWord(@"Your phone")]), @"Ask your AI app what is on its screen.", @"", @""]];
  NSString *step = [self stepLeft][@"id"] ?: @"plug";
  return @[step, wordsOf(step, maker)];
}

- (void)drawStep {
  NSArray *current = self.current;
  NSString *step = current[0];
  NSArray<NSString *> *words = current[1];
  BOOL moved = _shownStep && ![_shownStep isEqual:step];
  _shownStep = step;
  _picture.step = _guide[@"needWords"] && ![@[@"locked", @"asleep"] containsObject:step] ? @"plug" : step;
  _title.stringValue = MVWord(words[0]);
  _say.stringValue = MVWord(words[1]);
  _where.stringValue = MVWord(words[2]);
  _where.hidden = !words[2].length;
  BOOL failed = _got.length && !_getting;
  _more.stringValue = failed ? MVWord(@"Getting adb failed.") : _guide ? MVWord(words[3])
                                                                       : @"";
  _gotText.stringValue = _got ?: @"";
  _detailsOfGet.hidden = !failed;
  if (!failed) _gotCard.hidden = YES;
  _more.hidden = !_more.stringValue.length;
  NSDictionary *left = [self stepLeft];
  BOOL getting = [step isEqual:@"get-adb"];
  _termsLine.hidden = _get.hidden = !getting;
  _get.enabled = !_getting;
  _get.title = MVWord(_getting ? @"Getting adb…" : @"Accept and Get adb");
  BOOL unseen = left && ![left[@"sees"] boolValue] && !_guide[@"needWords"];
  _next.hidden = !unseen;
  _back.hidden = !unseen || !_passed.count;
  _open.hidden = _toClients.hidden = ![step isEqual:@"ready"];
  // no phone seen yet, or none plugged in: the place looks, every few seconds while it shows
  _looking.hidden = ![step isEqual:@"plug"];
  // one colour on a screen, for the act that comes next: the helper app's build has it at its own step alone, and while
  // the phone waits for a person's hand no button has it
  _runner.quiet = ![step isEqual:@"signing"];
  // it stands at that step, and once nothing is left to do, for a phone that needs it only to be measured
  _runner.waits = left && ![step isEqual:@"signing"];
  [self drawLists];
  if (!moved) return;
  MVSlideIn(_body, kSlideFrom);
  MVSlideIn(_picture, kSlideFrom);
  MVAnnounce(words[0]);
}

/// The steps of the phone that is there, or of the kind a person looks up meanwhile.
- (NSArray<NSDictionary *> *)stepsListed {
  if (self.seen) return _guide[@"steps"];
  for (NSDictionary *plan in _guide[@"plans"])
    if ([plan[@"hand"] isEqual:_hand]) return plan[@"steps"];
  return @[];
}

/// A phone is there: each has a step at least.
- (BOOL)seen {
  return [_guide[@"steps"] count] > 0;
}

- (void)drawLists {
  BOOL seen = self.seen;
  if (seen && _guide[@"hand"]) _hand = _guide[@"hand"];
  if (!_hand) _hand = [_guide[@"plans"] firstObject][@"hand"];
  _kinds.chosen = [_hand isEqual:@"android"] ? 1 : 0;
  _kinds.superview.hidden = seen;
  _ways.hidden = seen;
  NSArray<NSDictionary *> *steps = [self stepsListed];
  NSDictionary *left = [self stepLeft];
  NSUInteger now = left ? [steps indexOfObject:left] : NSNotFound;
  NSMutableArray<NSDictionary *> *items = [NSMutableArray arrayWithObject:@{@"title": wordsOf(@"plug", @"")[0], @"state": seen ? @"done" : @"now"}];
  [steps enumerateObjectsUsingBlock:^(NSDictionary *step, NSUInteger at, __unused BOOL *stop) {
    BOOL done = seen && ([step[@"done"] boolValue] || (left ? at < now : [self->_passed containsObject:step[@"id"]]));
    [items addObject:@{@"title": wordsOf(step[@"id"], self->_guide[@"maker"])[0], @"state": done ? @"done" : at == now ? @"now"
                                                                                                                       : @"later"}];
  }];
  [_ticks showItems:items];
  _path.hidden = !steps.count;
  [_runner show:_guide ?: @{}];
}

/// What was run from here came to an end: the next look says what it changed.
- (void)heard:(NSDictionary *)run {
  [_wifi heard:run];
  [_runner heard:run];
  // a team chosen or a runner signed moves the steps on
  if (([run[@"name"] isEqual:@"team"] || [run[@"name"] isEqual:@"runner"]) && run[@"code"]) MVAskClients(@"connect", @{@"fresh": @YES});
  if (![run[@"name"] isEqual:@"adb"]) return;
  if (run[@"started"]) {
    _getting = YES;
    _got = [NSMutableString string];
  }
  if (run[@"text"]) [_got appendString:run[@"text"]];
  if (run[@"code"]) {
    _getting = NO;
    if ([run[@"code"] intValue] == 0) _got = nil;
    MVAskClients(@"connect", @{@"fresh": @YES});
  }
  [self drawStep];
}

- (void)toggleGot:(id)sender {
  _gotCard.hidden = !_gotCard.hidden;
  _detailsOfGet.title = MVWord(_gotCard.hidden ? @"Show Details" : @"Hide Details");
}

- (void)readTerms:(id)sender {
  if (_guide[@"terms"]) MVOpenOutside(_guide[@"terms"]);
}

- (void)getAdb:(id)sender {
  MVAskClients(@"run", @{@"name": @"adb"});
}

- (void)stepNext:(id)sender {
  NSString *step = [self stepLeft][@"id"];
  if (step) [_passed addObject:step];
  [self drawStep];
}

- (void)stepBack:(id)sender {
  NSString *last;
  for (NSDictionary *step in _guide[@"steps"])
    if ([_passed containsObject:step[@"id"]]) last = step[@"id"];
  if (last) [_passed removeObject:last];
  [self drawStep];
}

/// A phone that was ready all along waits for this.
- (void)openPhone:(id)sender {
  if (self.onOpen && _guide[@"serial"]) self.onOpen(_guide[@"serial"]);
}

- (void)newSimulator:(id)sender {
  if (self.onNew) self.onNew(@"simulator");
}

- (void)newEmulator:(id)sender {
  if (self.onNew) self.onNew(@"emulator");
}

- (void)toClients:(id)sender {
  if (self.onPlace) self.onPlace(@"AI Clients");
}

@end
