// What gives a place its depth: capsules that keep their colour, a tile for each part of a page, the gradient behind a picture
// and the way a new step arrives. A colour here is drawn, as AppKit greys a bezel in a window behind others, which this
// window usually is.
#import "Label.h"
#import "Place.h"
#import "Window.h"

static const double kWordsHold = 4.5, kSymbolHolds = 3, kDarkenBy = 0.95, kPressedBy = 0.14, kDisabledWords = 0.4;
static const double kButtonHigh = 24, kButtonTall = 28, kButtonWide = 12, kButtonRound = 6, kSoftAlpha = 0.14, kWordsLift = 0.5, kDarkSoftAlpha = 0.34, kDarkWordsLift = 0.85, kPlainAlpha = 0.07, kDarkPlainAlpha = 0.1, kOverAlpha = 0.2, kRimAlpha = 0.28, kOutlineAlpha = 0.6;
static const double kTileRound = 0.28, kTileLift = 0.14;
static const double kPlateAlpha = 0.07, kPlateEdge = 0.16, kPlateRound = 6, kFocusEdge = 2;
static const double kChipHigh = 22, kChipWide = 9, kChipAlpha = 0.14;
static const double kSlideSeconds = 0.2, kFadeSeconds = 0.2;

static double channel(double value) {
  return value <= 0.03928 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4);
}

static double againstWhite(NSColor *color) {
  double light = 0.2126 * channel(color.redComponent) + 0.7152 * channel(color.greenComponent) + 0.0722 * channel(color.blueComponent);
  return 1.05 / (light + 0.05);
}

/// Darkened only as far as white on it needs: its hue stays. In sRGB throughout: a blended colour comes back in Generic RGB,
/// whose numbers this sum would read as better than they look.
static NSColor *holding(NSColor *color, double ratio) {
  NSColor *fill = [MVSolid(color) colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  for (int step = 0; step < 24 && againstWhite(fill) < ratio; step++) fill = [NSColor colorWithSRGBRed:fill.redComponent * kDarkenBy green:fill.greenComponent * kDarkenBy blue:fill.blueComponent * kDarkenBy alpha:1];
  return fill;
}

NSColor *MVFillFor(NSColor *color) {
  return holding(color, kWordsHold);
}

/// The words of one like the rest are regular, as the system's: weight is the one a person came for.
static NSFont *buttonFont(BOOL quiet) {
  return [NSFont systemFontOfSize:NSFont.systemFontSize weight:quiet ? NSFontWeightRegular : NSFontWeightMedium];
}

static void fillGradient(NSBezierPath *shape, NSColor *from, NSColor *to, double angle) {
  [[[NSGradient alloc] initWithStartingColor:from endingColor:to] drawInBezierPath:shape angle:angle];
}

@implementation MVAccentButton

@synthesize over = _over;

- (void)setOver:(NSColor *)over {
  _over = over;
  self.needsDisplay = YES;
}

- (void)setQuiet:(BOOL)quiet {
  _quiet = quiet;
  [self invalidateIntrinsicContentSize];
  self.needsDisplay = YES;
}

- (void)setBegins:(BOOL)begins {
  _begins = begins;
  self.needsDisplay = YES;
}

- (void)setTall:(BOOL)tall {
  _tall = tall;
  [self invalidateIntrinsicContentSize];
}

- (CGFloat)high {
  return _tall ? kButtonTall : kButtonHigh;
}

- (void)setHue:(NSColor *)hue {
  _hue = hue;
  self.needsDisplay = YES;
}

- (void)setEnabled:(BOOL)enabled {
  super.enabled = enabled;
  self.needsDisplay = YES;
}

- (void)setHasDestructiveAction:(BOOL)destructive {
  super.hasDestructiveAction = destructive;
  self.needsDisplay = YES;
}

- (void)setTitle:(NSString *)title {
  super.title = title;
  [self invalidateIntrinsicContentSize];
}

- (NSSize)intrinsicContentSize {
  return NSMakeSize(ceil([self.title sizeWithAttributes:@{NSFontAttributeName: buttonFont(_quiet)}].width) + 2 * kButtonWide, self.high);
}

- (NSColor *)wordsColor {
  if (!self.enabled) return [MVSolid(MVInkColor()) colorWithAlphaComponent:kDisabledWords];
  if (!_quiet) return NSColor.whiteColor;
  if (_over) return _over;
  // on a dark look the accent's blue read dimmer than the ink of one not chosen beside it: there it is lifted nearer the ink
  double lift = MVIsDark(self.effectiveAppearance) ? kDarkWordsLift : kWordsLift;
  return _hue ? [MVSolid(_hue) blendedColorWithFraction:lift ofColor:MVSolid(MVInkColor())] : MVInkColor();
}

/// What cannot be pressed has no colour, whatever it is for: a gradient at two thirds of itself still read as lit.
- (NSColor *)ground {
  BOOL dark = MVIsDark(self.effectiveAppearance);
  // on the accent of a chosen row a lighter plate left its words short of what a person can read
  if (_over) return [NSColor.blackColor colorWithAlphaComponent:kOverAlpha];
  if (!self.enabled || (_quiet && !_hue)) return MVRule(dark ? kDarkPlainAlpha : kPlainAlpha);
  if (_quiet) return [_hue colorWithAlphaComponent:dark ? kDarkSoftAlpha : kSoftAlpha];
  return self.hasDestructiveAction ? MVFillFor(MVRed()) : MVFill();
}

- (void)fill:(NSBezierPath *)shape {
  if (_begins && self.enabled && !_quiet && !self.hasDestructiveAction) return fillGradient(shape, MVFillFor(MVFillFrom()), MVFillFor(MVFillTo()), 0);
  [self.ground setFill];
  [shape fill];
}

- (void)drawRect:(NSRect)dirty {
  NSRect box = NSInsetRect(self.bounds, 0.5, MAX((NSHeight(self.bounds) - self.high) / 2, 0) + 0.5);
  NSBezierPath *shape = [NSBezierPath bezierPathWithRoundedRect:box xRadius:kButtonRound yRadius:kButtonRound];
  [NSGraphicsContext saveGraphicsState];
  [self fill:shape];
  if ((MVWithoutColor() || MVStrongContrast()) && (_quiet || !self.enabled)) {
    [MVRule(kOutlineAlpha) setStroke];
    shape.lineWidth = 1;
    [shape stroke];
  }
  if (self.isHighlighted) {
    [[NSColor colorWithWhite:0 alpha:kPressedBy] setFill];
    [shape fill];
  }
  // words wider than their button are cut inside it: drawn whole they run over what stands beside it
  NSMutableParagraphStyle *cut = [NSMutableParagraphStyle new];
  cut.lineBreakMode = self.lineBreakMode == NSLineBreakByTruncatingMiddle ? NSLineBreakByTruncatingMiddle : NSLineBreakByTruncatingTail;
  NSDictionary *look = @{NSFontAttributeName: buttonFont(_quiet), NSForegroundColorAttributeName: MVSolid(self.wordsColor), NSParagraphStyleAttributeName: cut};
  NSSize words = [self.title sizeWithAttributes:look];
  double wide = MIN(ceil(words.width), NSWidth(self.bounds) - kButtonWide);
  [self.title drawInRect:NSMakeRect(NSMidX(box) - wide / 2, NSMidY(box) - words.height / 2, wide, words.height) withAttributes:look];
  [NSGraphicsContext restoreGraphicsState];
}

@end

@interface MVTileView : NSView
@property(nonatomic, copy) NSString *symbol;
@property(nonatomic) NSColor *color;
@end

@implementation MVTileView
- (void)drawRect:(NSRect)dirty {
  // the palette's own colour, held only as far as a white symbol needs
  NSColor *low = holding(self.color, kSymbolHolds);
  NSColor *high = [low blendedColorWithFraction:kTileLift ofColor:NSColor.whiteColor];
  double round = NSWidth(self.bounds) * kTileRound;
  fillGradient([NSBezierPath bezierPathWithRoundedRect:self.bounds xRadius:round yRadius:round], high, low, -90);
  [[NSColor colorWithWhite:1 alpha:kRimAlpha] setStroke];
  [[NSBezierPath bezierPathWithRoundedRect:NSInsetRect(self.bounds, 0.5, 0.5) xRadius:round - 0.5 yRadius:round - 0.5] stroke];
  double side = NSWidth(self.bounds) * 0.56;
  NSImage *image = MVSymbol(self.symbol, NSColor.whiteColor, side, NSFontWeightSemibold);
  NSSize size = image.size;
  [image drawInRect:NSMakeRect(NSMidX(self.bounds) - size.width / 2, NSMidY(self.bounds) - size.height / 2, size.width, size.height)];
}

- (NSAccessibilityRole)accessibilityRole {
  return NSAccessibilityUnknownRole;
}
@end

static MVTileView *newTile(NSColor *color, CGFloat side) {
  MVTileView *tile = [MVTileView new];
  tile.color = color;
  [tile.widthAnchor constraintEqualToConstant:side].active = YES;
  [tile.heightAnchor constraintEqualToConstant:side].active = YES;
  return tile;
}

NSView *MVTile(NSString *symbol, NSColor *color, CGFloat side) {
  MVTileView *tile = newTile(color, side);
  tile.symbol = symbol;
  return tile;
}

NSView *MVPictureTile(NSString *file, NSColor *color, CGFloat side) {
  // read once for each file, as a list makes its rows again each time it is told
  static NSCache<NSString *, NSImage *> *read;
  read = read ?: [NSCache new];
  NSImage *image = [read objectForKey:file] ?: [[NSImage alloc] initWithContentsOfFile:file];
  if (!image.isValid) return MVTile(@"app.dashed", color, side);
  [read setObject:image forKey:file];
  NSImageView *view = [NSImageView imageViewWithImage:image];
  view.imageScaling = NSImageScaleProportionallyUpOrDown;
  // the app's name stands beside it
  MVUnheard(view);
  // an iOS app's icon is square in its bundle: the system rounds it where it stands, as here
  view.wantsLayer = YES;
  view.layer.cornerRadius = side * 0.225;
  view.layer.cornerCurve = kCACornerCurveContinuous;
  view.layer.masksToBounds = YES;
  [view.widthAnchor constraintEqualToConstant:side].active = YES;
  [view.heightAnchor constraintEqualToConstant:side].active = YES;
  return view;
}

@interface MVRuleView : NSView
@end

@implementation MVRuleView
- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVRule(0.1).CGColor;
}
@end

NSView *MVSeparator(void) {
  NSView *line = [MVRuleView new];
  line.wantsLayer = YES;
  [line.heightAnchor constraintEqualToConstant:1].active = YES;
  return line;
}

@interface MVPlateView : NSView
/// What it holds has the keyboard, in the window that has it.
@property(nonatomic) BOOL typing;
@end

static void *kResponderSeen = &kResponderSeen;

@implementation MVPlateView {
  // not held: the window holds the plate, and each kept the other for good. It takes its views out as it goes, which ends
  // the watch while it still stands
  __unsafe_unretained NSWindow *_watched;
}

- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  // white in the light look, as a field is on a Mac: grey, it read as one that takes nothing
  self.layer.backgroundColor = (MVIsDark(self.effectiveAppearance) ? MVRule(kPlateAlpha) : MVPageColor()).CGColor;
  // the accent whole: the system's ink of a ring is half seen through, 2.1:1 on a white field, where 3:1 is the least a mark is
  self.layer.borderColor = (_typing ? MVSolid(MVAccent()) : MVRule(kPlateEdge)).CGColor;
  self.layer.borderWidth = _typing ? kFocusEdge : 1;
}

- (void)setTyping:(BOOL)typing {
  if (typing == _typing) return;
  _typing = typing;
  self.needsDisplay = YES;
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  [self watch:self.window];
}

- (void)dealloc {
  [self watch:nil];
}

- (void)watch:(nullable NSWindow *)window {
  if (window == _watched) return;
  NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
  if (_watched) {
    [_watched removeObserver:self forKeyPath:@"firstResponder" context:kResponderSeen];
    [center removeObserver:self];
  }
  _watched = window;
  if (!window) return;
  [window addObserver:self forKeyPath:@"firstResponder" options:0 context:kResponderSeen];
  for (NSNotificationName name in @[NSWindowDidBecomeKeyNotification, NSWindowDidResignKeyNotification]) [center addObserver:self selector:@selector(look) name:name object:window];
  [self look];
}

- (void)observeValueForKeyPath:(nullable NSString *)path ofObject:(nullable id)object change:(nullable NSDictionary *)change context:(nullable void *)context {
  if (context == kResponderSeen) return [self look];
  [super observeValueForKeyPath:path ofObject:object change:change context:context];
}

/// A field's editor stands in the field while it types, so one look serves a field and an editor. A button on the plate has
/// a ring of its own, and words that are only read have none.
- (void)look {
  NSResponder *has = _watched.isKeyWindow ? _watched.firstResponder : nil;
  self.typing = [has isKindOfClass:NSText.class] && ((NSText *)has).editable && [(NSText *)has isDescendantOf:self];
}
@end

NSView *MVPlate(void) {
  NSView *plate = [MVPlateView new];
  plate.wantsLayer = YES;
  plate.layer.cornerRadius = kPlateRound;
  plate.layer.cornerCurve = kCACornerCurveContinuous;
  return plate;
}

@interface MVChipView : NSView
@property(nonatomic) NSColor *color;
@end

@implementation MVChipView
/// As wide as what it says: nothing beside it may stretch it. Its parts' own widths, summed: a fitting size would lay out a
/// subtree of its own each time the window asks.
- (NSSize)intrinsicContentSize {
  NSStackView *row = self.subviews.firstObject;
  double wide = row.spacing * (row.arrangedSubviews.count - 1);
  for (NSView *part in row.arrangedSubviews) wide += part.intrinsicContentSize.width;
  return NSMakeSize(ceil(wide) + 2 * kChipWide, kChipHigh);
}

- (void)drawRect:(NSRect)dirty {
  double round = NSHeight(self.bounds) / 2;
  [[self.color colorWithAlphaComponent:kChipAlpha] setFill];
  [[NSBezierPath bezierPathWithRoundedRect:self.bounds xRadius:round yRadius:round] fill];
}
@end

NSView *MVChip(NSString *symbol, NSString *words, NSColor *color) {
  MVChipView *chip = [MVChipView new];
  chip.color = color;
  MVInk *mark = [[MVInk alloc] initWithSymbol:symbol color:color size:10];
  NSTextField *text = MVText(words, MVStyleSub);
  text.textColor = color;
  NSStackView *row = [NSStackView stackViewWithViews:@[mark, text]];
  row.spacing = 4;
  row.translatesAutoresizingMaskIntoConstraints = NO;
  [chip addSubview:row];
  [chip setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  [chip setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  [NSLayoutConstraint activateConstraints:@[
    [row.centerXAnchor constraintEqualToAnchor:chip.centerXAnchor],
    [row.centerYAnchor constraintEqualToAnchor:chip.centerYAnchor],
  ]];
  return chip;
}

void MVChipSay(NSView *chip, NSString *words) {
  for (NSView *part in ((NSStackView *)chip.subviews.firstObject).arrangedSubviews)
    if ([part isKindOfClass:NSTextField.class]) ((NSTextField *)part).stringValue = words;
  [chip invalidateIntrinsicContentSize];
}

void MVSlideIn(NSView *view, double from) {
  view.wantsLayer = YES;
  MVFade(view.layer, 0, 1, kFadeSeconds);
  if (!MVMoves()) return;
  CABasicAnimation *slide = MVSpring(@"transform.translation.x", kSlideSeconds, 0);
  slide.fromValue = @(from);
  slide.toValue = @0;
  [view.layer addAnimation:slide forKey:@"slide"];
}
