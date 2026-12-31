// Words and controls of the hub's panes, at Apple's macOS sizes. Nothing here is vibrant: the window is usually behind the
// one a person types in, and what is read in it stays as strong there as in front.
#import "Window.h"
#import "Words.h"

// the Inspector's width, less what it leaves at its sides
static const double kPaneWordsWide = 288;
// a spring settles in about 1.5 times its perceptual length, and it is the settling that the ceiling of 300 ms is about
static const double kPulseSeconds = 0.16, kPulseBounce = 0.2;

@interface MVLabel : NSTextField
/// What it shows is an app's or a device's, or words a caller already put in the Mac's language: it stands as given.
@property(nonatomic) BOOL content;
/// Where above 0, the most its lines are measured at: less, as the layout gives it less.
@property(nonatomic) CGFloat widest;
@end

@implementation MVLabel {
  /// As wide as its words asked at `widest`, as last measured there.
  CGFloat _wide;
}

- (BOOL)allowsVibrancy {
  return NO;
}

/// The window's own words are put in the Mac's language here, where every word on a pane passes; content never is.
- (void)setStringValue:(NSString *)value {
  [super setStringValue:self.content ? value : MVWord(value)];
  [self measureAgain];
}

- (void)setFont:(NSFont *)font {
  [super setFont:font];
  [self measureAgain];
}

/// Words of another length or size, measured again from the most they may have.
- (void)measureAgain {
  _wide = 0;
  if (self.widest > 0 && self.preferredMaxLayoutWidth != self.widest) {
    self.preferredMaxLayoutWidth = self.widest;
    [self invalidateIntrinsicContentSize];
  }
}

/// Its lines as many as the width it was given needs: a pane narrowed by scroll bars that always show, or by words of
/// another language beside it, leaves a title less than it was measured at, and the line that wrapped had no room.
- (void)setFrameSize:(NSSize)size {
  [super setFrameSize:size];
  if (self.widest <= 0) return;
  // its words have the frame less its insets: measured at the whole of it, words that nearly fit lost their last line
  CGFloat given = MIN(NSWidth([self alignmentRectForFrame:(NSRect){.size = size}]), self.widest);
  if (given < 1 || fabs(self.preferredMaxLayoutWidth - given) < 0.5) return;
  self.preferredMaxLayoutWidth = given;
  [self invalidateIntrinsicContentSize];
}

/// As tall as its words wrap where it stands, and as wide as they asked at the most it may have, by the field's own
/// measure: one given less once then asked only that, and kept its words wrapped there as the room came back.
- (NSSize)intrinsicContentSize {
  NSSize size = super.intrinsicContentSize;
  if (self.widest <= 0) return size;
  if (self.preferredMaxLayoutWidth >= self.widest - 0.5) _wide = size.width;
  return NSMakeSize(MAX(size.width, _wide), size.height);
}
@end

/// How much of the main ink the plate under the pointer is, in light and in dark, how round, and how soon it comes and goes.
static const double kPointed = 0.06, kPointedDark = 0.1, kPointedRound = 6, kPointedSeconds = 0.12;

@implementation MVBarButton {
  NSTrackingArea *_over;
  CALayer *_plate;
}

- (BOOL)acceptsFirstMouse:(NSEvent *)event {
  return YES;
}

- (void)setAnswersPointer:(BOOL)answers {
  if (answers == _answersPointer) return;
  _answersPointer = answers;
  if (answers) return [self updateTrackingAreas];
  if (_over) [self removeTrackingArea:_over];
  _over = nil;
  [self point:NO];
}

- (void)updateTrackingAreas {
  [super updateTrackingAreas];
  if (!_answersPointer || _over) return;
  _over = [[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect owner:self userInfo:nil];
  [self addTrackingArea:_over];
}

- (NSRect)pointerPlate {
  return self.bounds;
}

/// Only its colour changes, so that it does for a person who asked for less motion too, at once.
- (void)point:(BOOL)points {
  if (points == _pointed || (points && !self.layer)) return;
  _pointed = points;
  if (!_plate) {
    _plate = [CALayer layer];
    _plate.cornerCurve = kCACornerCurveContinuous;
    _plate.opacity = 0;
    [self.layer insertSublayer:_plate atIndex:0];
  }
  if (points) [self layPlate];
  // from where it stands now: the pointer may leave as it still comes in
  CALayer *now = _plate.presentationLayer ?: _plate;
  MVFade(_plate, now.opacity, points ? 1 : 0, kPointedSeconds);
}

- (void)layPlate {
  if (!_plate) return;
  double part = MVIsDark(self.effectiveAppearance) ? kPointedDark : kPointed;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _plate.frame = self.pointerPlate;
  _plate.cornerRadius = kPointedRound - NSMinY(_plate.frame) / 2;
  _plate.backgroundColor = MVColorIn(self, [MVInkColor() colorWithAlphaComponent:part]).CGColor;
  [CATransaction commit];
}

- (void)mouseEntered:(NSEvent *)event {
  [super mouseEntered:event];
  if (_answersPointer && self.enabled) [self point:YES];
}

- (void)mouseExited:(NSEvent *)event {
  [super mouseExited:event];
  [self point:NO];
}

- (void)setEnabled:(BOOL)enabled {
  super.enabled = enabled;
  if (!enabled) [self point:NO];
}

- (void)setFrameSize:(NSSize)size {
  [super setFrameSize:size];
  if (_pointed) [self layPlate];
}

/// Hidden or taken away under the pointer, it hears of no exit.
- (void)viewDidHide {
  [super viewDidHide];
  [self point:NO];
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  [self point:NO];
}

- (BOOL)allowsVibrancy {
  return NO;
}
@end

void MVPinEdges(NSView *inner, NSView *outer) {
  inner.translatesAutoresizingMaskIntoConstraints = NO;
  [outer addSubview:inner];
  [NSLayoutConstraint activateConstraints:@[
    [inner.topAnchor constraintEqualToAnchor:outer.topAnchor],
    [inner.bottomAnchor constraintEqualToAnchor:outer.bottomAnchor],
    [inner.leadingAnchor constraintEqualToAnchor:outer.leadingAnchor],
    [inner.trailingAnchor constraintEqualToAnchor:outer.trailingAnchor],
  ]];
}

NSColor *MVSolid(NSColor *color) {
  return [NSColor colorWithName:nil
                dynamicProvider:^NSColor *(NSAppearance *look) {
                  __block NSColor *solid;
                  [look performAsCurrentDrawingAppearance:^{
                    solid = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
                  }];
                  return solid;
                }];
}

static NSColor *fixedIn(NSAppearance *look, NSColor *color) {
  __block NSColor *fixed = color;
  [look performAsCurrentDrawingAppearance:^{
    fixed = [NSColor colorWithCGColor:color.CGColor] ?: color;
  }];
  return fixed;
}

NSColor *MVColorIn(NSView *view, NSColor *color) {
  return fixedIn(view.effectiveAppearance, color);
}

NSColor *MVOnBlack(NSColor *color) {
  return fixedIn([NSAppearance appearanceNamed:NSAppearanceNameDarkAqua], color);
}

static void dress(NSTextField *field, MVStyle style) {
  const struct {
    CGFloat size;
    NSFontWeight weight;
    BOOL quiet;
  } kStyles[] = {
      [MVStyleHero] = {20, NSFontWeightSemibold, NO},
      [MVStyleTitle] = {15, NSFontWeightSemibold, NO},
      [MVStyleBody] = {13, NSFontWeightRegular, NO},
      [MVStyleStrong] = {13, NSFontWeightSemibold, NO},
      [MVStyleCallout] = {12, NSFontWeightRegular, NO},
      [MVStyleHeading] = {12, NSFontWeightSemibold, YES},
      [MVStyleNote] = {12, NSFontWeightRegular, YES},
      [MVStyleSub] = {11, NSFontWeightRegular, YES},
  };
  field.font = [NSFont systemFontOfSize:kStyles[style].size weight:kStyles[style].weight];
  field.textColor = kStyles[style].quiet ? MVQuietColor() : MVInkColor();
}

NSTextField *MVText(NSString *text, MVStyle style) {
  NSTextField *field = [MVLabel labelWithString:MVWord(text)];
  field.lineBreakMode = NSLineBreakByTruncatingTail;
  dress(field, style);
  return field;
}

void MVWrapsAtItsWidth(NSTextField *field, CGFloat widest) {
  field.preferredMaxLayoutWidth = widest;
  if ([field isKindOfClass:MVLabel.class]) ((MVLabel *)field).widest = widest;
}

void MVHoldContent(NSTextField *field) {
  if ([field isKindOfClass:MVLabel.class]) ((MVLabel *)field).content = YES;
}

NSTextField *MVContentText(NSString *text, MVStyle style) {
  NSTextField *field = MVText(@"", style);
  MVHoldContent(field);
  field.stringValue = text;
  return field;
}

NSTextField *MVWrappedText(NSString *text, MVStyle style) {
  NSTextField *field = [MVLabel wrappingLabelWithString:MVWord(text)];
  field.selectable = NO;
  field.maximumNumberOfLines = 3;
  field.lineBreakMode = NSLineBreakByWordWrapping;
  field.preferredMaxLayoutWidth = kPaneWordsWide;
  dress(field, style);
  return field;
}

NSImage *_Nullable MVSystemSymbol(NSString *name, NSString *_Nullable says) {
  // what a Mac below 14 has in place of each newer one: a tab, a tile or a menu's item with nothing on it says nothing
  NSString *older = @{
    @"accessibility": @"figure.arms.open",
    @"cable.connector.slash": @"cable.connector",
    @"gauge.with.dots.needle.33percent": @"gauge.medium",
    @"gauge.with.dots.needle.67percent": @"speedometer",
    @"point.topleft.down.to.point.bottomright.curvepath": @"point.topleft.down.curvedto.point.bottomright.up",
    @"smartphone": @"candybarphone",
  }[name];
  NSImage *now = [NSImage imageWithSystemSymbolName:name accessibilityDescription:says];
  return now || !older ? now : [NSImage imageWithSystemSymbolName:older accessibilityDescription:says];
}

NSImage *_Nullable MVSymbol(NSString *name, NSColor *color, CGFloat size, NSFontWeight weight) {
  // the system's shape at a size is the same each time: a list's first show asked it once a row, 0.5 ms of 17
  static NSCache<NSString *, NSImage *> *shapes;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    shapes = [NSCache new];
  });
  NSString *key = [NSString stringWithFormat:@"%@ %.2f %.2f", name, size, weight];
  NSImage *shape = [shapes objectForKey:key];
  if (!shape) {
    NSImage *found = MVSystemSymbol(name, nil);
    shape = [found imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPointSize:size weight:weight]];
    if (shape) [shapes setObject:shape forKey:key];
  }
  if (!shape) return nil;
  NSColor *ink = MVSolid(color);
  return [NSImage imageWithSize:shape.size
                        flipped:NO
                 drawingHandler:^BOOL(NSRect rect) {
                   [shape drawInRect:rect];
                   [ink set];
                   NSRectFillUsingOperation(rect, NSCompositingOperationSourceIn);
                   return YES;
                 }];
}

@implementation MVInk {
  NSImage *_image;
  NSString *_symbol;
  NSColor *_color;
}

@synthesize over = _over;

- (instancetype)initWithSymbol:(NSString *)symbol color:(NSColor *)color size:(CGFloat)size {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _size = size;
    [self paint:symbol color:color];
  }
  return self;
}

- (void)paint:(NSString *)symbol color:(NSColor *)color {
  _symbol = [symbol copy];
  _color = color;
  _image = MVSymbol(symbol, _over ?: color, self.size, NSFontWeightRegular);
  [self invalidateIntrinsicContentSize];
  self.needsDisplay = YES;
}

- (void)setOver:(NSColor *)over {
  if (over == _over) return;
  _over = over;
  if (_symbol) [self paint:_symbol color:_color];
}

- (NSSize)intrinsicContentSize {
  return _image.size;
}

- (BOOL)allowsVibrancy {
  return NO;
}

/// A click on it is the button's it stands on.
- (NSView *)hitTest:(NSPoint)point {
  return nil;
}

- (void)drawRect:(NSRect)dirty {
  NSSize shown = _image.size;
  [_image drawInRect:NSMakeRect((self.bounds.size.width - shown.width) / 2, (self.bounds.size.height - shown.height) / 2, shown.width, shown.height)];
}
@end

NSString *MVNeedSymbol(NSString *_Nullable need) {
  NSDictionary *symbols = @{@"locked": @"lock.fill", @"asleep": @"moon.zzz.fill", @"not-connected": @"cable.connector.slash", @"not-trusted": @"hand.raised.fill", @"simulator-off": @"power"};
  return symbols[need ?: @""] ?: @"exclamationmark.triangle.fill";
}

static NSString *gAnnounced;

void MVAnnounce(NSString *words) {
  gAnnounced = MVSentence(words);
  NSAccessibilityPostNotificationWithUserInfo(NSApp, NSAccessibilityAnnouncementRequestedNotification, @{NSAccessibilityAnnouncementKey: gAnnounced,
                                                                                                         NSAccessibilityPriorityKey: @(NSAccessibilityPriorityHigh)});
}

NSString *_Nullable MVLastAnnounced(void) {
  return gAnnounced;
}

CABasicAnimation *MVSpring(NSString *keyPath, double seconds, double bounce) {
  if (@available(macOS 14, *)) {
    CASpringAnimation *spring = [[CASpringAnimation alloc] initWithPerceptualDuration:seconds bounce:bounce];
    spring.keyPath = keyPath;
    spring.duration = spring.settlingDuration;
    return spring;
  }
  CABasicAnimation *eased = [CABasicAnimation animationWithKeyPath:keyPath];
  eased.duration = seconds;
  eased.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
  return eased;
}

/// From this scale of itself to its own size, about its centre, by an animation of the caller's.
static void growFrom(NSView *view, double scale, CABasicAnimation *grow) {
  view.wantsLayer = YES;
  // AppKit keeps a view's layer anchored at its corner, so the centre is carried by hand
  CGFloat x = NSMidX(view.bounds), y = NSMidY(view.bounds);
  grow.fromValue = [NSValue valueWithCATransform3D:CATransform3DTranslate(CATransform3DScale(CATransform3DMakeTranslation(x, y, 0), scale, scale, 1), -x, -y, 0)];
  grow.toValue = [NSValue valueWithCATransform3D:CATransform3DIdentity];
  [view.layer addAnimation:grow forKey:@"pulse"];
}

void MVPulse(NSView *view, double scale) {
  if (MVMoves()) growFrom(view, scale, MVSpring(@"transform", kPulseSeconds, kPulseBounce));
}

CAMediaTimingFunction *MVSettles(void) {
  return [CAMediaTimingFunction functionWithControlPoints:0.2F:0:0:1];
}

void MVComeForward(NSView *view, double scale, double seconds) {
  if (!MVMoves()) return;
  CABasicAnimation *grow = [CABasicAnimation animationWithKeyPath:@"transform"];
  grow.duration = seconds;
  grow.timingFunction = MVSettles();
  growFrom(view, scale, grow);
}

/// Unset, as the Mac asks.
static NSNumber *gHeldStill;
/// The moment motion was held, where a test holds it.
static NSDate *gHeldAt;

void MVHoldStill(BOOL held) {
  gHeldStill = @(held);
  gHeldAt = held ? NSDate.date : nil;
}

NSDate *MVNow(void) {
  return gHeldAt ?: NSDate.date;
}

BOOL MVMoves(void) {
  return gHeldStill ? !gHeldStill.boolValue : !NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion;
}

void MVFade(CALayer *layer, double from, double to, double seconds) {
  if (MVMoves()) {
    CABasicAnimation *fade = [CABasicAnimation animationWithKeyPath:@"opacity"];
    fade.fromValue = @(from);
    fade.toValue = @(to);
    fade.duration = seconds;
    fade.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
    [layer addAnimation:fade forKey:@"fade"];
  }
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  layer.opacity = to;
  [CATransaction commit];
}

void MVCrossfade(CALayer *layer, NSString *key, double seconds) {
  if (!MVMoves()) return;
  CATransition *fade = [CATransition animation];
  fade.type = kCATransitionFade;
  fade.duration = seconds;
  [layer addAnimation:fade forKey:key];
}
