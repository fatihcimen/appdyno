// The live numbers beside the device: one glass card a measure, in one container, each with a line of its last minute
// and its state in words and a symbol as well as a colour. What a device cannot give is a dash with the reason, never 0.
#import "Readings.h"
#import "Wait.h"
#import "Words.h"

enum { kHistory = 60,
       kLongest = 600 };
static const double kCardHeight = 92, kLineHeight = 26, kGlowAlpha = 0.38, kCardSide = 12;
// a frame this long is seen as a stutter, and marked where it fell
static const double kStutterMs = 100;
// the share of frames that may come late: past the first `measure_performance scroll` has a finding, past the second Android vitals calls
// a session slow
static const double kLateWatch = 0.10, kLatePoor = 0.25;

/// What each card shows, in the order it stands.
typedef struct {
  const char *field, *title, *unit, *symbol;
} MVMeasureRow;

static const MVMeasureRow kCards[] = {
    {"fps", "Frame rate", "fps", "speedometer"},
    {"jankyFrames", "Jank", "frames", "waveform.path.ecg"},
    {"frozenFrames", "Frozen", "frames", "snowflake"},
    {"cpuPercent", "CPU", "%", "cpu"},
    {"memoryMb", "Memory", "MB", "memorychip"},
    {"networkInKbps", "Network", "kbit/s", "arrow.up.arrow.down"},
};

MVLiveState MVStateOf(NSString *field, double value) {
  if ([field isEqual:@"jankyFrames"]) return value <= 0 ? MVLiveGood : value <= 3 ? MVLiveWarning
                                                                                  : MVLiveCritical;
  if ([field isEqual:@"frozenFrames"]) return value <= 0 ? MVLiveGood : MVLiveCritical;
  if ([field isEqual:@"cpuPercent"]) return value < 60 ? MVLiveGood : value < 90 ? MVLiveWarning
                                                                                 : MVLiveCritical;
  return MVLiveNeutral;
}

MVLiveState MVFramesState(NSDictionary *sample) {
  double drawn = [sample[@"framesDrawn"] doubleValue];
  id late = sample[@"jankyFrames"];
  if (drawn <= 0 || ![late isKindOfClass:NSNumber.class]) return MVLiveNeutral;
  double share = [late doubleValue] / drawn;
  return share <= kLateWatch ? MVLiveGood : share <= kLatePoor ? MVLiveWarning
                                                               : MVLiveCritical;
}

/// The words of a state: a state is never a colour alone.
static NSString *wordsOf(MVLiveState state) {
  return state == MVLiveGood ? @"Good" : state == MVLiveWarning ? @"Watch"
                                     : state == MVLiveCritical  ? @"Poor"
                                                                : @"";
}

static NSColor *colorOf(MVLiveState state) {
  return state == MVLiveGood ? MVGreen() : state == MVLiveWarning ? MVOrange()
                                       : state == MVLiveCritical  ? MVRed()
                                                                  : MVAccent();
}

static NSString *symbolOf(MVLiveState state) {
  return state == MVLiveGood ? @"checkmark.circle.fill" : state == MVLiveWarning ? @"exclamationmark.triangle.fill"
                                                      : state == MVLiveCritical  ? @"xmark.octagon.fill"
                                                                                 : nil;
}

NSNumber *MVReadingOf(NSDictionary *sample, NSString *field, NSNumber *pictureRate) {
  id value = sample[field];
  if ([value isKindOfClass:NSNumber.class]) return value;
  // what the device does not count, the window does: the picture's own rate
  return [field isEqual:@"fps"] ? pictureRate : nil;
}

NSString *MVReadingWords(double v, NSString *unit) {
  if ([unit isEqual:@"%"]) return MVPercent(v);
  // a decimal in the window's language, as a percent is: 29,6 MB in Turkish beside %1,8
  return v >= 100 || v == round(v) ? [NSString stringWithFormat:@"%.0f %@", v, unit] : [NSString stringWithFormat:@"%@ %@", MVDecimal(v), unit];
}

NSFont *MVRoundedFont(CGFloat size, NSFontWeight weight) {
  NSFontDescriptor *rounded = [[NSFont systemFontOfSize:size weight:weight].fontDescriptor fontDescriptorWithDesign:NSFontDescriptorSystemDesignRounded];
  return [NSFont fontWithDescriptor:rounded size:size] ?: [NSFont systemFontOfSize:size weight:weight];
}

@implementation MVSpark {
  double _values[kLongest];
  char _marks[kLongest];
  int _count;
  double _least, _room;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) _capacity = kHistory;
  return self;
}

- (void)setCapacity:(int)capacity {
  _capacity = MIN(capacity, kLongest);
}

- (void)add:(double)value {
  memmove(_values, _values + 1, sizeof(double) * (_capacity - 1));
  _values[_capacity - 1] = value;
  if (_count < _capacity) _count++;
  BOOL moved = NO;
  for (int i = 0; i < _capacity; i++) moved = moved || _values[i] > 0;
  if (!self.stays) self.hidden = !moved;
  self.needsDisplay = YES;
}

- (void)drawRect:(NSRect)dirty {
  double top = MAX(MAX(self.usual, _least), 1);
  for (int i = 0; i < _capacity; i++) top = MAX(top, _values[i] * (1 + _room));
  NSRect box = self.bounds;
  // a long line starts as wide as a short one: its room is not a reason to squeeze its first minute into a corner
  int span = self.fills ? MAX(_count, 2) : MAX(_count, MIN(_capacity, kHistory));
  double height = box.size.height - 3, step = box.size.width / (span - 1);
  double (^across)(int) = ^(int i) {
    return (i - (self->_capacity - span)) * step;
  };
  double (^level)(double) = ^(double v) {
    return 1.5 + v / top * height;
  };
  [MVRule(0.14) setStroke];
  NSBezierPath *base = [NSBezierPath bezierPath];
  base.lineWidth = 0.5;
  [base moveToPoint:NSMakePoint(0, 0.5)];
  [base lineToPoint:NSMakePoint(box.size.width, 0.5)];
  [base stroke];
  if (self.usual > 0) {
    NSBezierPath *usual = [NSBezierPath bezierPath];
    [usual moveToPoint:NSMakePoint(0, level(self.usual))];
    [usual lineToPoint:NSMakePoint(box.size.width, level(self.usual))];
    CGFloat dashes[] = {3, 3};
    [usual setLineDash:dashes count:2 phase:0];
    [usual stroke];
  }
  NSBezierPath *line = [NSBezierPath bezierPath];
  for (int i = _capacity - _count; i < _capacity; i++) {
    NSPoint p = NSMakePoint(across(i), level(_values[i]));
    if (line.isEmpty) [line moveToPoint:p];
    else [line lineToPoint:p];
  }
  NSColor *ink = self.color ?: MVAccent();
  if (self.glows && _count > 1) {
    NSBezierPath *under = [line copy];
    [under lineToPoint:NSMakePoint(across(_capacity - 1), 0)];
    [under lineToPoint:NSMakePoint(across(_capacity - _count), 0)];
    [under closePath];
    [[[NSGradient alloc] initWithStartingColor:[ink colorWithAlphaComponent:kGlowAlpha] endingColor:[ink colorWithAlphaComponent:0]] drawInBezierPath:under angle:-90];
  }
  [ink setStroke];
  line.lineWidth = self.glows ? 2 : 1.5;
  line.lineJoinStyle = NSLineJoinStyleRound;
  line.lineCapStyle = NSLineCapStyleRound;
  [line stroke];
  if (self.glows && _count) {
    NSPoint end = NSMakePoint(across(_capacity - 1), level(_values[_capacity - 1]));
    [ink setFill];
    [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(end.x - 5.5, end.y - 2.75, 5.5, 5.5)] fill];
  }
  // a stutter stands where it happened, in the second it happened
  [MVRed() setFill];
  for (int i = _capacity - _count; i < _capacity; i++)
    if (_marks[i]) NSRectFill(NSMakeRect(across(i) - 0.75, 0, 1.5, box.size.height));
}

- (void)mark {
  memmove(_marks, _marks + 1, _capacity - 1);
  _marks[_capacity - 1] = 1;
}

- (void)pass {
  memmove(_marks, _marks + 1, _capacity - 1);
  _marks[_capacity - 1] = 0;
}

@end

/// One measure: its name and state on a line, a large number, its last minute.
@interface MVMeasureCard : NSObject
@property(nonatomic) NSTextField *number, *state, *why;
@property(nonatomic) NSImageView *mark;
@property(nonatomic) MVSpark *spark;
@property(nonatomic, copy) NSString *field, *unit;
@property(nonatomic) NSView *pane;
@end

@implementation MVMeasureCard
@end

static NSTextField *small(NSString *text) {
  NSTextField *field = MVText(text, MVStyleSub);
  field.font = [NSFont systemFontOfSize:11 weight:NSFontWeightMedium];
  return field;
}

/// A card's ground: solid, as its numbers and lines stand over a moving picture, and glass is for controls. They read
/// on glass as the picture under them let them.
@interface MVHudCard : NSView
@end

@implementation MVHudCard
- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVSurfaceFill().CGColor;
  self.layer.borderColor = MVCardEdge().CGColor;
}

/// Its ground from the moment it stands in a window, in the window's look, not from its first draw: the picture under it
/// may draw first.
- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  if (self.window) [self.effectiveAppearance performAsCurrentDrawingAppearance:^{
    [self updateLayer];
  }];
}
@end

/// A page whose top is its first card's.
@interface MVHudPage : NSView
@end

@implementation MVHudPage
- (BOOL)isFlipped {
  return YES;
}
@end

/// A card's solid ground around what it holds, as each of the HUD's stands.
static MVHudCard *grounded(NSView *content) {
  MVHudCard *pane = [MVHudCard new];
  pane.wantsLayer = YES;
  pane.layer.cornerRadius = 18;
  pane.layer.cornerCurve = kCACornerCurveContinuous;
  pane.layer.borderWidth = 1;
  MVPinEdges(content, pane);
  return pane;
}

static MVMeasureCard *cardOf(const MVMeasureRow *row) {
  MVMeasureCard *card = [MVMeasureCard new];
  card.field = @(row->field);
  card.unit = @(row->unit);
  NSImageView *icon = [NSImageView imageViewWithImage:[NSImage imageWithSystemSymbolName:@(row->symbol) accessibilityDescription:nil]];
  icon.contentTintColor = MVQuietColor();
  card.state = small(@"");
  card.mark = [NSImageView new];
  NSView *gap = [NSView new];
  [gap setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSStackView *head = [NSStackView stackViewWithViews:@[icon, small(@(row->title)), gap, card.mark, card.state]];
  head.spacing = 4;
  card.number = [NSTextField labelWithString:@"–"];
  card.number.font = MVRoundedFont(24, NSFontWeightSemibold);
  card.spark = [MVSpark new];
  card.spark.hidden = YES;
  card.spark.glows = YES;
  [card.spark.heightAnchor constraintEqualToConstant:kLineHeight].active = YES;
  card.why = small(@"");
  card.why.lineBreakMode = NSLineBreakByTruncatingTail;
  card.why.maximumNumberOfLines = 2;
  card.why.cell.wraps = YES;
  card.why.hidden = YES;
  NSStackView *stack = [NSStackView stackViewWithViews:@[head, card.number, card.spark, card.why]];
  stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  stack.alignment = NSLayoutAttributeLeading;
  stack.spacing = 2;
  stack.edgeInsets = NSEdgeInsetsMake(10, 12, 10, 12);
  [head.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-24].active = YES;
  [card.spark.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-24].active = YES;
  [card.why.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-24].active = YES;
  card.pane = grounded(stack);
  [card.pane.heightAnchor constraintGreaterThanOrEqualToConstant:kCardHeight].active = YES;
  return card;
}

@implementation MVHud {
  NSMutableArray<MVMeasureCard *> *_cards;
  NSTextField *_noise;
  NSNumber *_pictureRate;
  /// From its showing to its first reading, what its cards wait for, on a card over them.
  MVWaitView *_waits;
  NSView *_waitsCard;
}

- (void)setPictureRate:(double)rate {
  _pictureRate = @(rate);
}

/// Its cards, made the first time it shows or is told something: a device's room never shows it, as its numbers are the
/// Inspector's there.
- (void)build {
  if (_cards) return;
  _cards = [NSMutableArray array];
  _waits = MVNewWait(MVStyleCallout, MVHudWidth - 2 * kCardSide);
  NSStackView *inset = [NSStackView stackViewWithViews:@[_waits]];
  inset.edgeInsets = NSEdgeInsetsMake(10, kCardSide, 10, kCardSide);
  [_waits.widthAnchor constraintEqualToAnchor:inset.widthAnchor constant:-2 * kCardSide].active = YES;
  _waitsCard = grounded(inset);
  _waitsCard.hidden = YES;
  NSMutableArray<NSView *> *panes = [NSMutableArray arrayWithObject:_waitsCard];
  for (size_t i = 0; i < sizeof kCards / sizeof kCards[0]; i++) {
    [_cards addObject:cardOf(&kCards[i])];
    [panes addObject:_cards.lastObject.pane];
  }
  _noise = small(@"Read with a stream running");
  _noise.lineBreakMode = NSLineBreakByTruncatingMiddle;
  MVHoldContent(_noise);
  [_noise setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSStackView *stack = [NSStackView stackViewWithViews:panes];
  stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  stack.alignment = NSLayoutAttributeLeading;
  stack.spacing = 8;
  stack.translatesAutoresizingMaskIntoConstraints = NO;
  for (NSView *pane in panes) [pane.widthAnchor constraintEqualToAnchor:stack.widthAnchor].active = YES;
  // the cards scroll in a window too short for all of them, where half fell off its foot; and are no taller than they
  // are where it has the room, so the note stands under the last
  NSScrollView *scroll = [NSScrollView new];
  scroll.drawsBackground = NO;
  scroll.hasVerticalScroller = YES;
  scroll.autohidesScrollers = YES;
  scroll.translatesAutoresizingMaskIntoConstraints = NO;
  MVHudPage *page = [MVHudPage new];
  page.translatesAutoresizingMaskIntoConstraints = NO;
  [page addSubview:stack];
  scroll.documentView = page;
  NSLayoutConstraint *fits = [scroll.heightAnchor constraintEqualToAnchor:page.heightAnchor];
  // under the window's own size, which holds at 500: above it, a short window was made as tall as all its cards
  fits.priority = NSLayoutPriorityWindowSizeStayPut - 10;
  _noise.translatesAutoresizingMaskIntoConstraints = NO;
  [self addSubview:scroll];
  [self addSubview:_noise];
  [NSLayoutConstraint activateConstraints:@[
    [page.topAnchor constraintEqualToAnchor:scroll.contentView.topAnchor],
    [page.leadingAnchor constraintEqualToAnchor:scroll.contentView.leadingAnchor],
    [page.widthAnchor constraintEqualToAnchor:scroll.contentView.widthAnchor],
    [stack.topAnchor constraintEqualToAnchor:page.topAnchor],
    [stack.bottomAnchor constraintEqualToAnchor:page.bottomAnchor],
    [stack.leadingAnchor constraintEqualToAnchor:page.leadingAnchor],
    [stack.trailingAnchor constraintEqualToAnchor:page.trailingAnchor],
    [scroll.topAnchor constraintEqualToAnchor:self.topAnchor],
    [scroll.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
    [scroll.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
    fits,
    [_noise.bottomAnchor constraintLessThanOrEqualToAnchor:self.bottomAnchor],
    [_noise.topAnchor constraintEqualToAnchor:scroll.bottomAnchor
                                     constant:6],
    [_noise.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                         constant:6],
    [_noise.trailingAnchor constraintLessThanOrEqualToAnchor:self.trailingAnchor
                                                    constant:-6],
  ]];
}

- (void)setHidden:(BOOL)hidden {
  if (!hidden) [self build];
  BOOL shows = self.hidden && !hidden;
  super.hidden = hidden;
  // shown again, it waits again for its first reading: nothing is read for it while it is put away
  if (shows) [self waitForReadings];
}

/// Its cards have nothing to say until a reading comes, as a device's source starts: a card over them says what they wait
/// for, and how long once past 3 s. Hiding it is what stops its readings: it has no Stop of its own.
- (void)waitForReadings {
  _waits.words = MVWord(@"Waiting for the first readings…");
  _waits.since = [NSDate date];
  _waitsCard.hidden = NO;
}

- (NSString *)shownFor:(NSString *)field {
  [self build];
  for (MVMeasureCard *card in _cards)
    if ([card.field isEqual:field]) return card.number.stringValue;
  return @"";
}

- (NSString *)whyFor:(NSString *)field {
  [self build];
  for (MVMeasureCard *card in _cards)
    if ([card.field isEqual:field]) return card.why.hidden ? @"" : card.why.stringValue;
  return @"";
}

- (void)show:(NSDictionary *)message {
  [self build];
  // a reading came: one it cannot give is an answer too, a dash with why
  if (!_waitsCard.hidden) _waitsCard.hidden = YES;
  NSDictionary *sample = message[@"sample"];
  NSDictionary *absent = sample[@"absent"];
  BOOL stutter = [sample[@"worstFrameMs"] doubleValue] >= kStutterMs;
  for (MVMeasureCard *card in _cards) {
    NSNumber *value = MVReadingOf(sample, card.field, _pictureRate);
    if (!value) {
      card.number.stringValue = @"\u2013";
      card.state.stringValue = @"";
      card.why.stringValue = absent[card.field] ?: @"";
      card.why.hidden = !absent[card.field];
      card.pane.toolTip = absent[card.field];
      card.mark.image = nil;
      card.spark.hidden = YES;
      continue;
    }
    // what a source says of a reading it does give stands beside it
    card.why.stringValue = absent[card.field] ?: @"";
    card.why.hidden = !absent[card.field];
    card.pane.toolTip = absent[card.field];
    // a still screen sends nothing to count, and is no fault
    BOOL still = [card.field isEqual:@"fps"] && value.doubleValue <= 0;
    MVLiveState state = still ? MVLiveNeutral : [card.field isEqual:@"fps"] ? MVFramesState(sample)
                                                                            : MVStateOf(card.field, value.doubleValue);
    double v = value.doubleValue;
    card.number.stringValue = still ? @"Still" : MVReadingWords(v, card.unit);
    card.state.stringValue = wordsOf(state);
    card.mark.image = symbolOf(state) ? [NSImage imageWithSystemSymbolName:symbolOf(state) accessibilityDescription:wordsOf(state)] : nil;
    card.mark.contentTintColor = colorOf(state);
    card.spark.color = colorOf(state);
    if (stutter && [card.field isEqual:@"fps"]) [card.spark mark];
    else [card.spark pass];
    [card.spark add:v];
  }
  // whose numbers these are, and that a stream ran beside them
  BOOL mirrored = [message[@"noise"] containsObject:@"mirrored"];
  NSString *app = [sample[@"app"] isKindOfClass:NSString.class] ? sample[@"app"] : nil;
  // the app's name is its own: only the words beside it are said in the Mac's language
  NSString *noise = mirrored ? MVWord(@"Read with a stream running") : @"";
  if (app) noise = mirrored ? MVFormat(@"%@, with a stream running", @[app]) : app;
  _noise.stringValue = noise;
  _noise.hidden = _noise.stringValue.length == 0;
}

@end

@implementation MVSpark (Scale)

- (double)least {
  return _least;
}

- (void)setLeast:(double)least {
  _least = least;
  self.needsDisplay = YES;
}

- (double)room {
  return _room;
}

- (void)setRoom:(double)room {
  _room = room;
  self.needsDisplay = YES;
}

- (void)clear {
  memset(_values, 0, sizeof _values);
  memset(_marks, 0, sizeof _marks);
  _count = 0;
  self.needsDisplay = YES;
}

@end

NSString *MVLiveWords(MVLiveState state) {
  return wordsOf(state);
}

NSString *MVLiveSymbol(MVLiveState state) {
  return symbolOf(state);
}

NSColor *MVLiveColor(MVLiveState state) {
  return colorOf(state);
}
