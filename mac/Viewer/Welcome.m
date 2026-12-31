// The welcome, a page of the hub's room: the dragon's moment at its head, and under it from the first frame the three things
// a person does first, each with the button that does it and a tick once it is done, wherever it was done. The movie holds
// no button up. It stands in the first room a person sees with nothing in it, and never again by itself: Skip, a step's
// button, a device or a place chosen take it away, and Help → Welcome plays it again over the room, whose device stays
// chosen behind it, as behind Goals and Help.
#import "FirstRun.h"
#import "HubParts.h"
#import "WelcomeStage.h"
#import "Words.h"

static const double kSide = 24, kBetween = 12, kStepsFrom = 24, kUnderStage = 0, kOverSteps = 24, kUnderHead = 4, kOthersApart = 8, kSkipHigh = 24, kSkipPad = 8;

@interface MVWelcomePage : NSView
@end

@implementation MVWelcomePage {
  __weak MVHub *_hub;
  MVWelcomeStage *_stage;
  MVStepper *_steps;
  MVAccentButton *_first, *_clients, *_prompts;
  NSButton *_skip, *_other, *_phone;
  /// The stage's height with a movie, and with none.
  NSLayoutConstraint *_tall, *_low;
  NSString *_otherKind;
  /// The other ways to a first device, under its step's words: Return and the filled button are the room's own default's.
  NSStackView *_others;
}

- (instancetype)initWithHub:(MVHub *)hub {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _hub = hub;
    _stage = [MVWelcomeStage new];
    _first = MVPlaceBegin(@"New Simulator…", @"welcomeFirst", self, @selector(chose:));
    _clients = MVPlaceBegin(@"Open AI Clients", @"welcomeClients", self, @selector(chose:));
    _prompts = MVPlaceBegin(@"Show Examples", @"welcomePrompts", self, @selector(chose:));
    _skip = [self quietWords:@"Skip" named:@"welcomeSkip" action:@selector(skip:)];
    _other = MVPlaceButton(@"New Emulator…", @"welcomeOther", self, @selector(chose:));
    _phone = MVPlaceButton(@"Connect a Phone", @"welcomePhone", self, @selector(chose:));
    _others = [NSStackView stackViewWithViews:@[_other, _phone]];
    _others.spacing = kOthersApart;
    _others.edgeInsets = NSEdgeInsetsMake(4, 0, 0, 0);
    // a person who came by a link knows nothing of it yet
    NSTextField *about = MVParagraph(@"Your simulators, emulators and phones in one window, for you and your AI client.", MVStyleBody);
    about.textColor = MVQuietColor();
    about.alignment = NSTextAlignmentCenter;
    _steps = MVNewStepper();
    NSTextField *head = MVText(@"Get Started", MVStyleTitle);
    NSStackView *column = MVPlaceColumn(@[_stage, about, head, _steps, MVPlaceRow([NSView new], @[_skip])], kBetween);
    // it is the welcome's own line, not the steps': the stage has room of its own under the word
    [column setCustomSpacing:kUnderStage afterView:_stage];
    [column setCustomSpacing:kOverSteps afterView:about];
    [column setCustomSpacing:kUnderHead afterView:head];
    column.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:column];
    NSLayoutConstraint *wide = [column.widthAnchor constraintEqualToConstant:MVWelcomeWide];
    wide.priority = NSLayoutPriorityDefaultHigh;
    NSLayoutConstraint *middle = [column.centerYAnchor constraintEqualToAnchor:self.safeAreaLayoutGuide.centerYAnchor];
    middle.priority = NSLayoutPriorityDefaultLow;
    // where the room is short, the dragon gives way first, made smaller as a whole: the steps are what a person came for
    _tall = [_stage.heightAnchor constraintEqualToAnchor:_stage.widthAnchor multiplier:MVWelcomeTall / MVWelcomeWide];
    _low = [_stage.heightAnchor constraintEqualToConstant:MVWelcomeLow];
    _tall.priority = _low.priority = NSLayoutPriorityDefaultHigh - 1;
    [_stage setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationVertical];
    [NSLayoutConstraint activateConstraints:@[
      wide,
      middle,
      _tall,
      [column.centerXAnchor constraintEqualToAnchor:self.centerXAnchor],
      [column.widthAnchor constraintLessThanOrEqualToAnchor:self.widthAnchor
                                                   constant:-2 * kSide],
      [column.topAnchor constraintGreaterThanOrEqualToAnchor:self.safeAreaLayoutGuide.topAnchor
                                                    constant:kSide],
      [column.bottomAnchor constraintLessThanOrEqualToAnchor:self.bottomAnchor
                                                    constant:-kSide],
    ]];
  }
  return self;
}

/// Words to press that ask for nothing: a way past the steps is no step, and beside their buttons a button of its own
/// looked like the last of them.
- (MVBarButton *)quietWords:(NSString *)title named:(NSString *)name action:(SEL)action {
  MVBarButton *words = MVMadeButton(MVBarButton.class, MVWord(title), self, action);
  words.identifier = name;
  words.bordered = NO;
  words.answersPointer = YES;
  words.attributedTitle = [[NSAttributedString alloc] initWithString:MVWord(title) attributes:@{NSFontAttributeName: [NSFont systemFontOfSize:NSFont.systemFontSize], NSForegroundColorAttributeName: MVQuietColor()}];
  // room for the plate under the pointer, and the least a pointer is sure to land on
  [NSLayoutConstraint activateConstraints:@[
    [words.widthAnchor constraintEqualToConstant:ceil(words.attributedTitle.size.width) + 2 * kSkipPad],
    [words.heightAnchor constraintEqualToConstant:kSkipHigh],
  ]];
  return words;
}

/// The steps, ticked; the one to do now has the accent and Return, and a step done has its button no more.
- (void)tick {
  MVHub *hub = _hub;
  NSArray<NSDictionary *> *items = [hub startedItems:@[_first, _clients, _prompts] detailed:YES];
  NSString *title = hub.primaryTitle;
  if (![_first.title isEqual:title]) _first.title = title;
  _otherKind = hub.otherDeviceKind;
  _other.hidden = !_otherKind;
  if (_otherKind) {
    NSString *other = MVWord([_otherKind isEqual:@"emulator"] ? @"New Emulator…" : @"New Simulator…");
    if (![_other.title isEqual:other]) _other.title = other;
  }
  _phone.hidden = hub.primaryConnects;
  _others.hidden = _other.hidden && _phone.hidden;
  NSArray<NSString *> *details = [items valueForKey:@"detail"];
  [@[_first, _clients, _prompts] enumerateObjectsUsingBlock:^(MVAccentButton *button, NSUInteger at, __unused BOOL *stop) {
    BOOL now = [items[at][@"state"] isEqual:@"now"];
    button.quiet = !now;
    button.keyEquivalent = now ? @"\r" : @"";
    // out of its row, a button says what it is for
    button.accessibilityHelp = details[at];
  }];
  // a first step done has none of its buttons any more
  if (items[0][@"end"]) {
    NSMutableDictionary *first = [items[0] mutableCopy];
    first[@"below"] = _others;
    items = [@[first] arrayByAddingObjectsFromArray:[items subarrayWithRange:NSMakeRange(1, items.count - 1)]];
  }
  [_steps showItems:items];
}

- (void)chose:(NSButton *)sender {
  if (sender == _other) {
    if ([_otherKind isEqual:_hub.otherDeviceKind]) [_hub welcomeChose:_otherKind];
    return;
  }
  NSString *step = @{@"welcomeFirst": @"first", @"welcomePhone": @"Connect a Phone", @"welcomeClients": @"AI Clients", @"welcomePrompts": @"AI Clients"}[sender.identifier];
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
  [_stage end];
}

- (void)viewWillMoveToWindow:(NSWindow *)window {
  [super viewWillMoveToWindow:window];
  if (!window) [_stage end];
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

/// A page of the room no row of the sidebar names: what is chosen stays behind it, as behind Goals and Help.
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

- (void)skipWelcome:(id)sender {
  [self leaveWelcome];
}

- (void)welcomeChose:(NSString *)step {
  // a person clicked: the hub takes the keyboard the one way a window here does
  if (!_window.offscreen) MVPresent(_window, MVShowFocused);
  [self leaveWelcome];
  if ([step isEqual:@"first"]) [self doPrimary:nil];
  else if ([step isEqual:@"simulator"] || [step isEqual:@"emulator"]) [self ask:step];
  else [self goTo:step];
}

@end
