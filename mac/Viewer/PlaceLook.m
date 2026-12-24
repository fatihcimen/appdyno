// What gives a place its depth: capsules that keep their colour, a tile for each part of a page, the gradient behind a picture
// and the way a new step arrives. A colour here is drawn, as AppKit greys a bezel in a window behind others, which this
// window usually is.
#import "Place.h"
#import "Window.h"

static const double kWordsHold = 4.5, kSymbolHolds = 3, kDarkenBy = 0.95, kPressedBy = 0.14, kDisabledAlpha = 0.66;
static const double kButtonHigh = 28, kButtonWide = 14, kSoftAlpha = 0.14, kWordsLift = 0.5, kDarkSoftAlpha = 0.34, kDarkWordsLift = 0.85, kPlainAlpha = 0.09, kRimAlpha = 0.28, kOutlineAlpha = 0.6;
static const double kTileRound = 0.28, kTileLift = 0.14, kWashRound = 12;
static const double kPlateAlpha = 0.07, kPlateEdge = 0.16, kPlateRound = 9, kFocusEdge = 2;
static const double kChipHigh = 22, kChipWide = 9, kChipAlpha = 0.14;
static const double kBoxRound = 10, kBoxInset = 14;
static const double kHeadTile = 44, kHeadGap = 14;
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

static NSFont *buttonFont(void) {
  return [NSFont systemFontOfSize:NSFont.systemFontSize weight:NSFontWeightSemibold];
}

static void fillGradient(NSBezierPath *shape, NSColor *from, NSColor *to, double angle) {
  [[[NSGradient alloc] initWithStartingColor:from endingColor:to] drawInBezierPath:shape angle:angle];
}

@implementation MVAccentButton

- (void)setQuiet:(BOOL)quiet {
  _quiet = quiet;
  self.needsDisplay = YES;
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
  return NSMakeSize(ceil([self.title sizeWithAttributes:@{NSFontAttributeName: buttonFont()}].width) + 2 * kButtonWide, kButtonHigh);
}

- (NSColor *)wordsColor {
  if (!_quiet) return NSColor.whiteColor;
  // on a dark look the accent's blue read dimmer than the ink of one not chosen beside it: there it is lifted nearer the ink
  double lift = MVIsDark(self.effectiveAppearance) ? kDarkWordsLift : kWordsLift;
  return _hue ? [MVSolid(_hue) blendedColorWithFraction:lift ofColor:MVSolid(MVInkColor())] : MVInkColor();
}

- (void)fill:(NSBezierPath *)shape {
  if (self.hasDestructiveAction && !_quiet) {
    [MVFillFor(MVRed()) setFill];
    [shape fill];
  } else if (!_quiet) {
    fillGradient(shape, MVFillFor(MVFillFrom()), MVFillFor(MVFillTo()), 0);
  } else {
    [(_hue ? [_hue colorWithAlphaComponent:MVIsDark(self.effectiveAppearance) ? kDarkSoftAlpha : kSoftAlpha] : MVRule(kPlainAlpha)) setFill];
    [shape fill];
  }
}

- (void)drawRect:(NSRect)dirty {
  NSRect box = NSInsetRect(self.bounds, 0.5, MAX((NSHeight(self.bounds) - kButtonHigh) / 2, 0) + 0.5);
  NSBezierPath *shape = [NSBezierPath bezierPathWithRoundedRect:box xRadius:NSHeight(box) / 2 yRadius:NSHeight(box) / 2];
  [NSGraphicsContext saveGraphicsState];
  if (!self.enabled) CGContextSetAlpha(NSGraphicsContext.currentContext.CGContext, kDisabledAlpha);
  [self fill:shape];
  if (!_quiet || MVWithoutColor()) {
    [(_quiet ? MVRule(kOutlineAlpha) : [NSColor colorWithWhite:1 alpha:kRimAlpha]) setStroke];
    shape.lineWidth = 1;
    [shape stroke];
  }
  if (self.isHighlighted) {
    [[NSColor colorWithWhite:0 alpha:kPressedBy] setFill];
    [shape fill];
  }
  NSDictionary *look = @{NSFontAttributeName: buttonFont(), NSForegroundColorAttributeName: MVSolid(self.wordsColor)};
  NSSize words = [self.title sizeWithAttributes:look];
  [self.title drawAtPoint:NSMakePoint(NSMidX(box) - words.width / 2, NSMidY(box) - words.height / 2) withAttributes:look];
  [NSGraphicsContext restoreGraphicsState];
}

@end

@interface MVGroupView : NSView
@end

@implementation MVGroupView
- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVGroupColor().CGColor;
  self.layer.borderColor = MVCardEdge().CGColor;
  // its ground is near the page's: a person who asked for more contrast has its edge drawn
  self.layer.borderWidth = MVStrongContrast() ? 1 : 0;
}
@end

NSView *MVGroupBox(NSView *content, CGFloat tall) {
  NSView *box = [MVGroupView new];
  box.wantsLayer = YES;
  box.layer.cornerRadius = kBoxRound;
  box.layer.cornerCurve = kCACornerCurveContinuous;
  return MVInsetIn(box, content, NSEdgeInsetsMake(tall, kBoxInset, tall, kBoxInset));
}

/// An empty card's line: its words wrap at the width they are given once laid out, so that a card wider than the
/// Inspector's least is as tall as its lines there, with no blank band under one.
@interface MVEmptyLine : NSStackView
@end

@implementation MVEmptyLine
- (void)layout {
  [super layout];
  NSTextField *note = (NSTextField *)self.arrangedSubviews.lastObject;
  CGFloat wide = NSWidth([note alignmentRectForFrame:note.frame]);
  if (wide <= 0 || fabs(note.preferredMaxLayoutWidth - wide) <= 0.5) return;
  note.preferredMaxLayoutWidth = wide;
  [super layout];
}
@end

static NSStackView *emptyLine(NSString *symbol, NSString *words) {
  static const double kMarkWide = 22, kMarkGap = 10, kPaneInset = 16;
  MVInk *mark = [[MVInk alloc] initWithSymbol:symbol color:MVQuietColor() size:16];
  [mark.widthAnchor constraintEqualToConstant:kMarkWide].active = YES;
  NSTextField *note = MVPaneNote(words);
  // whole in as many lines as it takes: three cut Activity's in Turkish at the Inspector's least, "…en yenisi"
  note.maximumNumberOfLines = 0;
  // the room beside the mark in a pane of the Inspector at its least, until the line is laid out at the width it has
  note.preferredMaxLayoutWidth = MVInspectorWidth - 2 * kPaneInset - 2 * kBoxInset - kMarkWide - kMarkGap;
  // and the card as wide as the pane, however short its words
  [note setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSStackView *line = [MVEmptyLine stackViewWithViews:@[mark, note]];
  line.spacing = kMarkGap;
  return line;
}

NSView *MVEmptyCard(NSString *symbol, NSString *words) {
  return MVCard(emptyLine(symbol, words), 10);
}

NSView *MVEmptyBox(NSString *symbol, NSString *words) {
  return MVGroupBox(emptyLine(symbol, words), 10);
}

@interface MVTileView : NSView
@property(nonatomic, copy) NSString *symbol, *letter;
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
  if (self.letter) {
    NSDictionary *look = @{NSFontAttributeName: MVRoundedFont(side, NSFontWeightBold), NSForegroundColorAttributeName: NSColor.whiteColor};
    NSSize size = [self.letter sizeWithAttributes:look];
    [self.letter drawAtPoint:NSMakePoint(NSMidX(self.bounds) - size.width / 2, NSMidY(self.bounds) - size.height / 2) withAttributes:look];
    return;
  }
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
  // an iOS app's icon is square in its bundle: the system rounds it where it stands, as here
  view.wantsLayer = YES;
  view.layer.cornerRadius = side * 0.225;
  view.layer.cornerCurve = kCACornerCurveContinuous;
  view.layer.masksToBounds = YES;
  [view.widthAnchor constraintEqualToConstant:side].active = YES;
  [view.heightAnchor constraintEqualToConstant:side].active = YES;
  return view;
}

NSView *MVLetterTile(NSString *letter, NSColor *color, CGFloat side) {
  MVTileView *tile = newTile(color, side);
  tile.letter = letter;
  return tile;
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
  NSWindow *_watched;
}

- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  // white in the light look, as a field is on a Mac: grey, it read as one that takes nothing
  self.layer.backgroundColor = (MVIsDark(self.effectiveAppearance) ? MVRule(kPlateAlpha) : MVPageColor()).CGColor;
  self.layer.borderColor = (_typing ? NSColor.keyboardFocusIndicatorColor : MVRule(kPlateEdge)).CGColor;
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

@interface MVWashView : NSView
@end

@implementation MVWashView
- (void)drawRect:(NSRect)dirty {
  fillGradient([NSBezierPath bezierPathWithRoundedRect:self.bounds xRadius:kWashRound yRadius:kWashRound], MVFillFor(MVFillFrom()), MVFillFor(MVFillTo()), -60);
}
@end

NSView *MVWash(void) {
  return [MVWashView new];
}

NSView *MVPlaceHead(NSString *symbol, NSColor *color, NSString *title, NSString *sentence) {
  NSStackView *words = [NSStackView stackViewWithViews:@[MVText(title, MVStyleHero), MVParagraph(sentence, MVStyleBody)]];
  words.orientation = NSUserInterfaceLayoutOrientationVertical;
  words.alignment = NSLayoutAttributeLeading;
  words.spacing = 2;
  NSStackView *head = [NSStackView stackViewWithViews:@[MVTile(symbol, color, kHeadTile), words]];
  head.spacing = kHeadGap;
  return head;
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
