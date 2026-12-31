// Tips: three, each for a way in of one or two keys that a person may not know is there, each shown once, and no more than
// one a day. A tip stands in place under the sidebar's search, takes neither the keyboard nor a click it was not given, and
// is said to VoiceOver. It comes only at a calm moment: no sheet, no drag, no typing, no recording or capture, no welcome;
// otherwise it waits for the next. It is never made in the pass that asked for it, so a list's pass builds none. Its close button or Esc puts it away for good.
#import "FirstRun.h"
#import "HubParts.h"
#import "Network.h"
#import "Words.h"

/// How long after a key a person is taken to type still, and how long a tip that waits waits before it looks again.
static const NSTimeInterval kTyping = 2, kAgain = 2;
/// How many devices make a list worth searching.
static const NSUInteger kLong = 7;
static const double kCloseSide = 20;
/// The hub kept behind for a test shows tips only where the test asks: the rest of its pictures stand as they were.
static BOOL gTipsBehind;
static NSTimeInterval gLastKey;

void MVTipsBehind(BOOL shown) {
  gTipsBehind = shown;
}

/// Each tip: its name, kept once seen, and its words.
static NSArray<NSArray<NSString *> *> *tips(void) {
  return @[
    @[@"numbers", @"Press ⌘1 to ⌘8 to choose one of the first eight devices in the sidebar."],
    @[@"search", @"Press ⌥⌘F to search your devices. Return chooses the first one found."],
    @[@"open", @"File › Open… (⌘O) opens a run's report, a HAR file or a flow."],
  ];
}

@interface MVTipView : NSView
@property(nonatomic, copy) NSString *name;
@end

@implementation MVTipView
@end

@implementation MVHub (Tips)

/// What a tip is for is at hand now: two devices to choose between, a long list, a file Open… opens.
- (BOOL)tipFits:(NSString *)name {
  if ([name isEqual:@"numbers"]) return _devices.count >= 2;
  if ([name isEqual:@"search"]) return _devices.count >= kLong;
  return MVFirstRunMet(@"madeFile");
}

/// Nothing a tip would come in the way of.
- (BOOL)calm {
  if (_window.attachedSheet || NSEvent.pressedMouseButtons || NSProcessInfo.processInfo.systemUptime - gLastKey < kTyping) return NO;
  if (_welcome && _placeShown == _welcome) return NO;
  MVWindow *holder = [self holder];
  // a pane not made yet records and captures nothing: none is made to be asked
  return !holder.recording && ![(MVFlowPane *)[holder.inspector madePane:MVPaneFlow] recording] && ![(MVNetworkPane *)[holder.inspector madePane:MVPaneNetwork] capturing];
}

/// The first tip that fits, where it is calm now; else it is looked for again in a moment.
- (void)tipIfCalm {
  if (_tip || (_window.offscreen && !gTipsBehind)) return;
  for (NSArray<NSString *> *tip in tips()) {
    if (!MVTipMayShow(tip[0]) || ![self tipFits:tip[0]]) continue;
    // one that fits waits for a calm moment, looked for again in a moment while nothing else asks
    if (![self calm]) return [self performSelector:@selector(tipIfCalm) withObject:nil afterDelay:kAgain];
    return [self showTip:tip[0] words:MVWord(tip[1])];
  }
}

- (void)offerTip {
  if (_tip || (_window.offscreen && !gTipsBehind)) return;
  // a tip is never urgent: it is looked for after the pass that asked, a list's or a run's, which is drawn without it
  [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(tipIfCalm) object:nil];
  [self performSelector:@selector(tipIfCalm) withObject:nil afterDelay:0];
}

- (void)showTip:(NSString *)name words:(NSString *)words {
  MVTipShownToday();
  MVTipView *tip = [MVTipView new];
  tip.name = name;
  NSTextField *said = MVParagraph(@"", MVStyleNote);
  // its words stand whole, with their keys as they are typed
  MVHoldContent(said);
  said.stringValue = words;
  NSButton *close = [NSButton buttonWithImage:[NSImage imageWithSystemSymbolName:@"xmark.circle.fill" accessibilityDescription:MVWord(@"Close Tip")] target:self action:@selector(closeTip:)];
  close.bordered = NO;
  close.identifier = @"tipClose";
  close.refusesFirstResponder = YES;
  close.contentTintColor = MVQuietColor();
  close.accessibilityLabel = MVWord(@"Close Tip");
  // the least a pointer is sure to land on
  [close.widthAnchor constraintEqualToConstant:kCloseSide].active = YES;
  [close.heightAnchor constraintEqualToConstant:kCloseSide].active = YES;
  [said setContentHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSStackView *line = [NSStackView stackViewWithViews:@[[[MVInk alloc] initWithSymbol:@"lightbulb" color:MVAccent() size:14], said, close]];
  line.alignment = NSLayoutAttributeTop;
  line.spacing = 6;
  NSView *card = MVCard(line, 8);
  card.translatesAutoresizingMaskIntoConstraints = NO;
  [tip addSubview:card];
  [NSLayoutConstraint activateConstraints:@[
    [card.leadingAnchor constraintEqualToAnchor:tip.leadingAnchor],
    [card.trailingAnchor constraintEqualToAnchor:tip.trailingAnchor],
    [card.topAnchor constraintEqualToAnchor:tip.topAnchor],
    [card.bottomAnchor constraintEqualToAnchor:tip.bottomAnchor],
  ]];
  tip.accessibilityElement = YES;
  tip.accessibilityRole = NSAccessibilityGroupRole;
  tip.accessibilityLabel = MVFormat(@"Tip: %@", @[words]);
  _tip = tip;
  [_sideHead addArrangedSubview:tip];
  MVSlideIn(tip, 8);
  MVAnnounce(tip.accessibilityLabel);
}

/// Closed by its button or by Esc: seen, and never again.
- (void)closeTip:(id)sender {
  MVTipView *tip = (MVTipView *)_tip;
  if (!tip) return;
  MVTipSeen(tip.name);
  _tip = nil;
  [tip removeFromSuperview];
}

/// Each key the hub's window hears: a person types, and no tip comes for a moment; Esc puts the tip that stands away.
- (BOOL)tipHeardKey:(NSEvent *)event {
  gLastKey = event.timestamp;
  if (event.keyCode != 53 || !_tip || event.windowNumber != _window.windowNumber || _window.attachedSheet) return NO;
  [self closeTip:nil];
  return YES;
}

- (nullable NSString *)tipShown {
  return ((MVTipView *)_tip).name;
}

@end
