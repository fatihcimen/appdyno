// What sits over the picture, for a person's eyes: how the stream is, and a request for a person. None of it
// touches the device, and a click anywhere but on its button goes to the picture.
#import "Inspector.h"
#import "Label.h"
#import "Place.h"
#import "Toast.h"
#import "Viewer.h"
#import "Window.h"
#import "Words.h"

// a state said to VoiceOver once it held this long: connecting and reconnecting in turn were said one over another
static const double kCardWidth = 264, kInset = 16, kNarrowInset = 4, kLeastWords = 88, kDot = 24, kBrief = 15, kDotSeconds = 0.3, kSaySeconds = 1;
// the round ground of a wheel alone, black over whatever the picture under it is; and when it comes, as a wait over
// sooner shows none, and how long it takes to
static const double kWheelInset = 12, kWheelGround = 0.55, kWheelAfter = 0.3, kWheelSeconds = 0.18;
// connecting past this long is no flap: a first picture took 0.3 s on a quiet Mac, and 2 to 7 s where a window had to
// wait for a device to answer first
static const double kSlowSeconds = 8;
static double gSlowSeconds = kSlowSeconds;
NSString *const MVStarting = @"starting";

/// A click on it is the picture's, even with a card showing; only a button is its own.
@interface MVOverlayCard : MVNoteView
/// Its button by a symbol alone, hidden while the card has room for its words.
@property(nonatomic, nullable) MVSymbolButton *brief;
@property(nonatomic) NSArray<NSLayoutConstraint *> *insets;
/// It holds a wheel and no words.
@property(nonatomic) BOOL wheel;
@end

@implementation MVOverlayCard
- (NSView *)hitTest:(NSPoint)point {
  NSView *hit = [super hitTest:point];
  return [hit isKindOfClass:NSButton.class] ? hit : nil;
}

- (void)updateLayer {
  [super updateLayer];
  if (_wheel) self.layer.backgroundColor = [NSColor colorWithWhite:0 alpha:kWheelGround].CGColor;
}

/// Its lines wrap at the width the card has: measured at the card's own width, a narrow window's card was as tall as
/// that width needs and cut them.
- (void)layout {
  [super layout];
  BOOL again = [self fitWords];
  if (again) [super layout];
  again = NO;
  for (NSView *part in ((NSStackView *)self.subviews.firstObject).arrangedSubviews) {
    if (![part isKindOfClass:NSTextField.class]) continue;
    NSTextField *field = (NSTextField *)part;
    // the width its words have, which a label's frame passes on each side: measured at its frame, a line a little
    // wider than the card took one line's height and drew as two, cut
    CGFloat wide = NSWidth([field alignmentRectForFrame:field.frame]);
    if (wide > 0 && fabs(field.preferredMaxLayoutWidth - wide) > 0.5) {
      field.preferredMaxLayoutWidth = wide;
      again = YES;
    }
  }
  if (again) [super layout];
}

/// A pane opened in a window made small leaves the device some 60 points: the words stood over it cut and the button was
/// four wide. There the card is its symbol and its button's, and the Inspector beside it says the state in words.
- (BOOL)fitWords {
  if (!_brief || NSWidth(self.bounds) <= 0) return NO;
  NSStackView *stack = (NSStackView *)self.subviews.firstObject;
  CGFloat needs = kLeastWords;
  for (NSView *part in stack.arrangedSubviews)
    if (part != _brief && [part isKindOfClass:NSButton.class]) needs = MAX(needs, part.intrinsicContentSize.width);
  BOOL narrow = NSWidth(self.bounds) < needs + 2 * kInset, offers = NO, changed = NO;
  for (NSView *part in stack.arrangedSubviews) {
    if (part == _brief || ![part isKindOfClass:NSControl.class] || [part isKindOfClass:NSImageView.class]) continue;
    offers |= [part isKindOfClass:NSButton.class];
    changed |= part.hidden != narrow;
    part.hidden = narrow;
  }
  _brief.hidden = !narrow || !offers;
  for (NSLayoutConstraint *inset in _insets) inset.constant = (inset.constant < 0 ? -1 : 1) * (narrow ? kNarrowInset : kInset);
  return changed;
}
@end

static NSImageView *symbol(NSString *name, NSColor *tint) {
  NSImage *image = MVSystemSymbol(name, nil);
  NSImageView *view = [NSImageView imageViewWithImage:[image imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPointSize:24 weight:NSFontWeightRegular]]];
  view.contentTintColor = tint;
  // the words under it say what it shows
  MVUnheard(view);
  // its name, which a check reads: a symbol's image keeps none
  view.identifier = name;
  return view;
}

/// Words as they are given: the window's own come said by their caller, and what an agent asks a person stands as it wrote it.
static NSTextField *words(NSString *text, CGFloat size, NSFontWeight weight, NSColor *color) {
  // the card's title is a heading, as a pane's is
  NSTextField *field = weight > NSFontWeightRegular ? MVWrappedText(@"", MVStyleTitle) : [NSTextField wrappingLabelWithString:@""];
  MVHoldContent(field);
  field.stringValue = text;
  field.maximumNumberOfLines = 0;
  field.font = [NSFont systemFontOfSize:size weight:weight];
  field.textColor = color;
  field.alignment = NSTextAlignmentCenter;
  field.selectable = NO;
  field.drawsBackground = NO;
  field.preferredMaxLayoutWidth = kCardWidth - 2 * kInset;
  return field;
}

/// A solid card of the palette's, always in its dark form: it sits on a dimmed picture, and a material would sample a live one.
static MVOverlayCard *card(NSArray<NSView *> *parts, double inset) {
  MVOverlayCard *box = [MVOverlayCard new];
  box.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
  box.wantsLayer = YES;
  box.layer.cornerRadius = 14;
  box.layer.cornerCurve = kCACornerCurveContinuous;
  box.layer.borderWidth = 1;
  box.translatesAutoresizingMaskIntoConstraints = NO;
  NSStackView *stack = [NSStackView stackViewWithViews:parts];
  stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  stack.spacing = 8;
  stack.translatesAutoresizingMaskIntoConstraints = NO;
  [box addSubview:stack];
  // words as wide as the card, centred in it, so that they wrap at its width whatever it is
  for (NSView *part in parts)
    if ([part isKindOfClass:NSTextField.class]) [part.widthAnchor constraintEqualToAnchor:stack.widthAnchor].active = YES;
  box.insets = @[
    [stack.leadingAnchor constraintEqualToAnchor:box.leadingAnchor
                                        constant:inset],
    [stack.trailingAnchor constraintEqualToAnchor:box.trailingAnchor
                                         constant:-inset],
  ];
  [NSLayoutConstraint activateConstraints:box.insets];
  [NSLayoutConstraint activateConstraints:@[
    [stack.topAnchor constraintEqualToAnchor:box.topAnchor
                                    constant:inset],
    [stack.bottomAnchor constraintEqualToAnchor:box.bottomAnchor
                                       constant:-inset],
  ]];
  return box;
}

/// A card put in `view`, across from the middle of `over`, as wide as a card is where `view` has the room.
static void place(MVOverlayCard *box, NSView *view, NSView *over, NSLayoutConstraint *vertical) {
  [view addSubview:box];
  NSLayoutConstraint *wide = [box.widthAnchor constraintEqualToConstant:kCardWidth];
  wide.priority = NSLayoutPriorityDefaultHigh;
  // a wheel alone is as wide as it is
  wide.active = !box.wheel;
  [NSLayoutConstraint activateConstraints:@[
    vertical,
    [box.centerXAnchor constraintEqualToAnchor:over.centerXAnchor],
    [box.leadingAnchor constraintGreaterThanOrEqualToAnchor:view.leadingAnchor
                                                   constant:12],
    [box.trailingAnchor constraintLessThanOrEqualToAnchor:view.trailingAnchor
                                                 constant:-12],
  ]];
}

/// A wheel alone, small and round, that waits for `said`: a wait that is over in a moment needs no card across the
/// picture to say what the bar over it says already.
static MVOverlayCard *wheelCard(NSProgressIndicator *wheel, NSString *said) {
  // of the larger size: it is all that stands on a whole device's screen
  wheel.controlSize = NSControlSizeRegular;
  MVOverlayCard *box = card(@[wheel], kWheelInset);
  box.wheel = YES;
  box.layer.borderWidth = 0;
  box.layer.cornerRadius = kWheelInset + wheel.intrinsicContentSize.height / 2;
  wheel.accessibilityLabel = said;
  return box;
}

static id _Nullable orNil(id value) {
  return value == NSNull.null ? nil : value;
}

/// What a state of the stream looks like: what holds it up, where it says.
static NSString *symbolOf(NSString *state, NSString *_Nullable need) {
  if (need.length) return MVNeedSymbol(need);
  if ([state isEqual:@"waiting"] || [state isEqual:@"paused"]) return @"pause.circle";
  if ([state isEqual:@"stopped"]) return @"exclamationmark.triangle.fill";
  return @"arrow.triangle.2.circlepath";
}

/// Whether what a wait is for is done on the device, or with its cable, and the picture comes back by itself once it is:
/// asked each second, it needs no button.
static BOOL comesBack(NSString *_Nullable need) {
  return [@[@"locked", @"not-connected"] containsObject:need ?: @""];
}

#ifdef MV_SELFTEST
void MVTestSlowConnect(double seconds) {
  gSlowSeconds = seconds > 0 ? seconds : kSlowSeconds;
}
#endif

@implementation MVOverlay {
  __weak NSView *_view, *_stage;
  MVOverlayCard *_stateCard, *_banner;
  NSString *_bannerId;
  /// What the card and the banner say now, to be said again over the picture once it comes.
  NSArray *_stateSaid;
  /// What VoiceOver last heard of the stream's state, nil for live, and the count of changes asked to be said.
  NSArray *_heard;
  NSUInteger _sayings;
  NSDictionary *_bannerSaid;
  BOOL _pictured, _assumed;
  /// When the wait for a picture began, 0 with none, through every try of it; and the count of cards shown.
  double _waitsSince;
  NSUInteger _cards;
}

- (instancetype)initInView:(NSView *)view stage:(NSView *)stage {
  if ((self = [super init])) {
    _view = view;
    _stage = stage;
  }
  return self;
}

/// Where a card stands: in the stage, the window's room for the device, as wide as the stage lets it. In the picture's
/// own view it had no size before the first picture, and a short window's narrow picture cut its words at its width.
- (nullable NSView *)host {
  return _stage ?: _view;
}

/// What a card stands across from: the picture once it came, the stage until then.
- (nullable NSView *)over {
  return _pictured ? _view : self.host;
}

- (void)pictureCame {
  if (_pictured) return;
  _pictured = YES;
  if (_stateCard) [self sayAgain];
  if (_banner) [self showBanner:_bannerSaid];
}

/// A dot where a touch landed on another's behalf, gone by itself: purple where an agent made it.
- (void)showTouchAtX:(double)x y:(double)y agent:(BOOL)agent {
  CALayer *dot = [CALayer layer];
  CGSize size = _view.bounds.size;
  NSColor *color = agent ? MVAgent() : MVAccent();
  dot.frame = CGRectMake(x * size.width - kDot / 2, (1 - y) * size.height - kDot / 2, kDot, kDot);
  dot.cornerRadius = kDot / 2;
  dot.borderWidth = 2;
  dot.borderColor = MVColorIn(_view, color).CGColor;
  dot.backgroundColor = MVColorIn(_view, [color colorWithAlphaComponent:0.3]).CGColor;
  [_view.layer addSublayer:dot];
  MVFade(dot, 1, 0, kDotSeconds);
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kDotSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [dot removeFromSuperlayer];
  });
}

- (void)expectPicture {
  if (_pictured || _stateSaid) return;
  [self showState:@"connecting" title:@"Connecting" fix:nil need:nil];
  _assumed = YES;
}

- (void)pictureDrawn {
  if (_assumed) [self showState:nil title:nil fix:nil need:nil];
}

/// The card as it was told, or assumed, made again: over the picture, once its size came, or with what it offers by now.
- (void)sayAgain {
  BOOL assumed = _assumed;
  [self showState:_stateSaid[0] title:orNil(_stateSaid[1]) fix:orNil(_stateSaid[2]) need:orNil(_stateSaid[3])];
  _assumed = assumed;
}

/// The card again once the wait has been long, if it still waits: what it says then is said to a screen reader too.
- (void)showSlowAfter:(double)seconds {
  NSUInteger card = _cards;
  __weak MVOverlay *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(MAX(seconds, 0) * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    MVOverlay *overlay = weak;
    if (!overlay || overlay->_cards != card) return;
    [overlay sayAgain];
    if (overlay->_view.window) MVAnnounce(MVWord(@"This is taking longer than usual."));
  });
}

- (void)showState:(nullable NSString *)state title:(nullable NSString *)title fix:(nullable NSString *)fix need:(nullable NSString *)need {
  [_stateCard removeFromSuperview];
  _stateCard = nil;
  _stateSaid = nil;
  _assumed = NO;
  _cards++;
  BOOL waits = [state isEqual:@"connecting"] || [state isEqual:@"reconnecting"];
  if (!waits) _waitsSince = 0;
  else if (_waitsSince <= 0) _waitsSince = MVNowMs();
  double left = gSlowSeconds - (MVNowMs() - _waitsSince) / 1000;
  BOOL slow = waits && left <= 0, starts = [state isEqual:MVStarting];
  NSView *view = self.host;
  NSArray *said = state ? @[state, title ?: NSNull.null, fix ?: NSNull.null, need ?: NSNull.null] : nil;
  [self sayState:said];
  if (!state || !view) return;
  _stateSaid = said;
  NSMutableArray<NSView *> *parts = [NSMutableArray array];
  if (waits || starts) {
    NSProgressIndicator *spin = [NSProgressIndicator new];
    spin.style = NSProgressIndicatorStyleSpinning;
    spin.controlSize = NSControlSizeSmall;
    [spin startAnimation:nil];
    if (waits && !slow && !fix.length) {
      [self showWheel:spin for:MVWord(title ?: state) in:view];
      return [self showSlowAfter:left];
    }
    // the words under it say what it waits for
    MVUnheard(spin);
    [parts addObject:spin];
  } else {
    [parts addObject:symbol(symbolOf(state, need), NSColor.whiteColor)];
  }
  [parts addObject:words(MVWord(title ?: state), 15, NSFontWeightSemibold, MVInkColor())];
  if (fix.length) [parts addObject:words(MVFixSaid(fix), 12, NSFontWeightRegular, MVInkColor())];
  if (slow) [parts addObject:words(MVWord(@"This is taking longer than usual."), 12, NSFontWeightRegular, MVInkColor())];
  // what no one can wait out alone gets a step of its own
  BOOL off = [need isEqual:@"simulator-off"] && [state isEqual:@"waiting"];
  if (off) [parts addObject:MVPlacePrimary(@"Start", @"cardStart", self, @selector(start:))];
  else if (slow || [state isEqual:@"stopped"] || ([state isEqual:@"waiting"] && !comesBack(need))) [parts addObject:MVPlacePrimary(@"Try Again", @"tryAgain", self, @selector(tryAgain:))];
  MVSymbolButton *brief = off ? [MVSymbolButton buttonNamed:@"cardStartBrief" symbol:@"play.fill" size:kBrief label:@"Start" target:self action:@selector(start:)] : [MVSymbolButton buttonNamed:@"tryAgainBrief" symbol:@"arrow.clockwise" size:kBrief label:@"Try Again" target:self action:@selector(tryAgain:)];
  brief.hidden = YES;
  [parts addObject:brief];
  _stateCard = card(parts, kInset);
  _stateCard.brief = brief;
  [self standIn:view];
  if (waits && !slow) [self showSlowAfter:left];
}

- (void)standIn:(NSView *)view {
  NSView *over = self.over;
  place(_stateCard, view, over, [_stateCard.centerYAnchor constraintEqualToAnchor:over.centerYAnchor]);
}

/// A wheel in the place of the state's card, once the wait has taken longer than a first picture does on a quiet Mac; at
/// once for a person who asked for less motion.
- (void)showWheel:(NSProgressIndicator *)wheel for:(NSString *)said in:(NSView *)view {
  _stateCard = wheelCard(wheel, said);
  [self standIn:view];
  if (!MVMoves()) return;
  MVOverlayCard *box = _stateCard;
  box.alphaValue = 0;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kWheelAfter * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    box.alphaValue = 1;
    MVFade(box.layer, 0, 1, kWheelSeconds);
  });
}

/// A change of the stream's state, said once it held `kSaySeconds`: a flap is said as it ends, and one that ends where it
/// began is not said at all.
- (void)sayState:(nullable NSArray *)said {
  NSUInteger asked = ++_sayings;
  __weak MVOverlay *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kSaySeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [weak said:said asked:asked];
  });
}

- (void)said:(nullable NSArray *)said asked:(NSUInteger)asked {
  // live is said only after a wait that was: a window coming up says nothing of it
  if (asked != _sayings || !_view.window || (said ? [said isEqual:_heard] : !_heard)) return;
  _heard = said;
  if (!said) return MVAnnounce(@"Live");
  NSString *title = MVWord(orNil(said[1]) ?: said[0]), *fix = orNil(said[2]);
  MVAnnounce(fix.length ? [NSString stringWithFormat:@"%@. %@", title, MVFixSaid(fix)] : title);
}

- (void)start:(id)sender {
  if (_onStart) _onStart();
}

- (void)tryAgain:(id)sender {
  if (_waitsSince > 0) {
    // asked for anew: the wait is counted from now, and the card shows that it goes on
    _waitsSince = MVNowMs();
    [self sayAgain];
  }
  MVEmitFrom(_view, @{@"op": @"control", @"name": @"reconnect"});
}

- (void)showBanner:(NSDictionary *)m {
  NSString *was = _bannerId;
  [self hideBanner];
  NSView *view = self.host;
  if (!view) return;
  _bannerId = m[@"id"];
  _bannerSaid = m;
  NSMutableArray<NSView *> *parts = [NSMutableArray arrayWithArray:@[
    symbol(@"hand.raised", MVMarkAmber()),
    words(m[@"title"] ?: MVWord(@"Needs you"), 15, NSFontWeightSemibold, MVInkColor()),
    // an agent's own reason as it came; what a device waits for in the window's language
    words(m[@"text"] ? MVSentence(m[@"text"]) : MVWord(@"A person is needed"), 12, NSFontWeightRegular, MVInkColor()),
  ]];
  _banner = card(parts, kInset);
  _banner.identifier = MVBannerName;
  // under the toolbar, over the stage, which may run under a toolbar of glass: over the device's foot it hid what a
  // person was asked to tap
  NSView *stage = _stage ?: view;
  place(_banner, stage, stage, [_banner.topAnchor constraintEqualToAnchor:stage.safeAreaLayoutGuide.topAnchor constant:12]);
  MVToastBelow(_banner);
  // said once a request: the same one asked again, as an agent's call that ran out asks, is not said again
  if (![m[@"id"] isEqual:was]) MVAnnounce(MVFormat(@"Needs you: %@", @[m[@"text"] ? MVSentence(m[@"text"]) : MVWord(@"A person is needed")]));
}

- (void)hideBanner {
  [_banner removeFromSuperview];
  _banner = nil;
  _bannerId = nil;
  _bannerSaid = nil;
}

@end
