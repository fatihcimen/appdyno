// The controls of the Network window's bars that draw their own words and marks: AppKit fades a button's and a pop-up's
// in a window behind others, which this one usually is, under what can be read.
#import "Choices.h"
#import "NetworkScope.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kBarHigh = 24, kBarSide = 8, kBarGap = 5, kArrows = 9;
/// A control of the toolbar: its words, which follow the system's and not the pane's text size, and its mark.
static const double kToolWords = 13, kToolMark = 14, kToolWide = 17;
/// A chip of the scope bar at the pane's own text size.
static const double kChipHigh = 22, kChipMark = 10;

static NSFont *toolFont(void) {
  return [NSFont monospacedDigitSystemFontOfSize:kToolWords weight:NSFontWeightRegular];
}

static CGFloat wideOf(NSString *words, NSFont *font) {
  return words.length ? ceil([words sizeWithAttributes:@{NSFontAttributeName: font}].width) : 0;
}

/// The ground of a control in a bar that is on or pressed.
static NSBezierPath *barPill(NSView *view, CGFloat high) {
  NSRect box = NSInsetRect(view.bounds, 0, MAX((NSHeight(view.bounds) - high) / 2, 0));
  return [NSBezierPath bezierPathWithRoundedRect:box xRadius:NSHeight(box) / 2 yRadius:NSHeight(box) / 2];
}

/// Words in a bar, in the middle of its height; and where they end.
static CGFloat drawBarWords(NSView *view, NSString *words, NSFont *font, NSColor *ink, CGFloat left) {
  NSDictionary *look = @{NSFontAttributeName: font, NSForegroundColorAttributeName: ink};
  NSSize size = [words sizeWithAttributes:look];
  [words drawAtPoint:NSMakePoint(left, round(NSMidY(view.bounds) - size.height / 2)) withAttributes:look];
  return left + ceil(size.width);
}

/// What one of them draws over its ground, `on` of the ink; one that takes nothing now, fainter.
static void drawInBar(NSControl *control, CGFloat high, double on, void (^draw)(void)) {
  [NSGraphicsContext saveGraphicsState];
  // as one layer: a mark drawn by itself takes no alpha of the context's, and stood as bright as one that works
  CGContextRef page = NSGraphicsContext.currentContext.CGContext;
  if (!control.enabled) {
    CGContextSetAlpha(page, 0.5);
    CGContextBeginTransparencyLayer(page, NULL);
  }
  if (on > 0) {
    [MVRule(on) setFill];
    [barPill(control, high) fill];
  }
  draw();
  if (!control.enabled) CGContextEndTransparencyLayer(page);
  [NSGraphicsContext restoreGraphicsState];
}

static void drawBarMark(NSView *view, NSImage *mark, CGFloat left) {
  NSSize size = mark.size;
  [mark drawInRect:NSMakeRect(left, round(NSMidY(view.bounds) - size.height / 2), size.width, size.height) fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
}

@implementation MVBarPopUp

- (instancetype)initWithFrame:(NSRect)frame pullsDown:(BOOL)pullsDown {
  if ((self = [super initWithFrame:frame pullsDown:pullsDown])) self.bordered = NO;
  return self;
}

- (BOOL)wantsUpdateLayer {
  return NO;
}

- (void)selectItemAtIndex:(NSInteger)index {
  [super selectItemAtIndex:index];
  // what it lists changes with what it shows, and its width is its widest item's
  [self invalidateIntrinsicContentSize];
  self.needsDisplay = YES;
}

- (void)setEnabled:(BOOL)enabled {
  super.enabled = enabled;
  self.needsDisplay = YES;
}

- (void)setSymbol:(NSString *)symbol {
  _symbol = [symbol copy];
  self.needsDisplay = YES;
}

- (void)setHue:(NSColor *)hue {
  _hue = hue;
  self.needsDisplay = YES;
}

- (void)setBrief:(BOOL)brief {
  if (brief == _brief) return;
  _brief = brief;
  [self invalidateIntrinsicContentSize];
  self.needsDisplay = YES;
}

- (NSString *)shownWords {
  return _brief ? @"" : self.titleOfSelectedItem ?
                                                 : @"";
}

- (nullable NSImage *)mark {
  if (!_symbol) return nil;
  NSColor *ink = _hue ?: MVInkColor();
  NSImage *mark = MVSymbol(_symbol, ink, kToolMark, NSFontWeightMedium);
  // a wide one, as a hare is, takes no more of the bar than those beside it, and one in its place moves nothing
  return mark.size.width > kToolWide ? MVSymbol(_symbol, ink, kToolMark * kToolWide / mark.size.width, NSFontWeightMedium) : mark;
}

- (NSSize)intrinsicContentSize {
  CGFloat words = wideOf(self.shownWords, toolFont());
  return NSMakeSize(2 * kBarSide + ceil(self.mark.size.width) + kBarGap + (words > 0 ? words + kBarGap : 0) + kArrows, kBarHigh);
}

- (void)drawRect:(NSRect)dirty {
  drawInBar(self, kBarHigh, self.isHighlighted ? 0.1 : 0, ^{
    NSImage *mark = self.mark;
    if (mark) drawBarMark(self, mark, kBarSide);
    drawBarWords(self, self.shownWords, toolFont(), self.hue ?: MVInkColor(), kBarSide + ceil(mark.size.width) + kBarGap);
    NSImage *arrows = MVSymbol(@"chevron.up.chevron.down", MVQuietColor(), 9, NSFontWeightSemibold);
    drawBarMark(self, arrows, NSMaxX(self.bounds) - kBarSide - arrows.size.width);
  });
}

- (void)drawFocusRingMask {
  [barPill(self, kBarHigh) fill];
}

- (NSRect)focusRingMaskBounds {
  return self.bounds;
}

@end

static NSFont *chipFont(void) {
  return MVPaneDigits(12, NSFontWeightMedium);
}

@implementation MVScopeChip

+ (instancetype)chipNamed:(NSString *)name words:(NSString *)words tip:(NSString *)tip target:(id)target action:(SEL)action {
  MVScopeChip *chip = MVMadeButton(self, words, target, action);
  chip.identifier = name;
  chip.buttonType = NSButtonTypePushOnPushOff;
  chip.bordered = NO;
  chip.toolTip = tip;
  // a chip with no words of its own is named by what it does
  if (!words.length) chip.accessibilityLabel = tip;
  return chip;
}

- (BOOL)wantsUpdateLayer {
  return NO;
}

- (void)again {
  [self invalidateIntrinsicContentSize];
  self.needsDisplay = YES;
  self.superview.needsLayout = YES;
}

- (void)setCount:(NSString *)count {
  if (count == _count || [count isEqual:_count]) return;
  _count = [count copy];
  // to VoiceOver its name, and then how many
  self.accessibilityLabel = count ? [NSString stringWithFormat:@"%@, %@", self.title, count] : self.title;
  [self again];
}

- (void)setSymbol:(NSString *)symbol {
  if (symbol == _symbol || [symbol isEqual:_symbol]) return;
  _symbol = [symbol copy];
  [self again];
}

- (void)setHue:(NSColor *)hue {
  _hue = hue;
  self.needsDisplay = YES;
}

- (void)setDoes:(NSString *)does {
  _does = [does copy];
  [self again];
}

- (void)setTitle:(NSString *)title {
  if ([title isEqual:self.title]) return;
  super.title = title;
  [self again];
}

- (void)setState:(NSControlStateValue)state {
  super.state = state;
  self.needsDisplay = YES;
}

- (void)setEnabled:(BOOL)enabled {
  super.enabled = enabled;
  self.needsDisplay = YES;
}

- (nullable NSImage *)drawnIn:(NSColor *)ink {
  return _symbol ? MVSymbol(_symbol, ink, self.markSize, NSFontWeightSemibold) : nil;
}

- (NSSize)intrinsicContentSize {
  CGFloat wide = 2 * kBarSide, high = self.high;
  NSFont *font = self.font;
  NSImage *mark = [self drawnIn:MVInkColor()];
  if (!self.words.length && !_count.length) return NSMakeSize(MAX(round(high * 24 / kChipHigh), ceil(mark.size.width) + kBarSide), high);
  for (NSNumber *part in @[@(mark.size.width), @(wideOf(self.words, font)), @(wideOf(_count, font)), @(wideOf(_does, font)), @([self tail].size.width)])
    if (part.doubleValue > 0) wide += ceil(part.doubleValue) + kBarGap;
  return NSMakeSize(wide - kBarGap, high);
}

- (NSString *)words {
  return self.title;
}

- (NSFont *)font {
  return chipFont();
}

- (CGFloat)high {
  return kChipHigh * MVPaneTextScale();
}

- (CGFloat)markSize {
  return (self.title.length ? kChipMark : 12) * MVPaneTextScale();
}

/// On, its words stand in the main ink over its ground, where a hue would not read, and its mark keeps the hue.
- (NSColor *)wordsInk {
  return self.state == NSControlStateValueOn ? MVInkColor() : _hue ?
                                                                   : MVQuietColor();
}

- (NSColor *)countInk {
  return self.wordsInk;
}

/// What stands after its words: nothing, but in one that opens a menu.
- (nullable NSImage *)tail {
  return nil;
}

- (void)drawRect:(NSRect)dirty {
  BOOL on = self.state == NSControlStateValueOn;
  CGFloat high = self.high;
  NSColor *ink = self.wordsInk;
  drawInBar(self, high, on ? 0.16 : self.isHighlighted ? 0.1
                                                       : 0,
            ^{
              if (on && (MVWithoutColor() || MVStrongContrast())) {
                [MVRule(0.6) setStroke];
                [barPill(self, high) stroke];
              }
              NSImage *mark = [self drawnIn:self.hue ?: ink];
              CGFloat left = kBarSide;
              if (!self.words.length && !self.count.length) return drawBarMark(self, mark, round((NSWidth(self.bounds) - mark.size.width) / 2));
              if (mark) {
                drawBarMark(self, mark, left);
                left += ceil(mark.size.width) + kBarGap;
              }
              if (self.words.length) left = drawBarWords(self, self.words, self.font, ink, left) + kBarGap;
              if (self.count.length) left = drawBarWords(self, self.count, self.font, self.countInk, left) + kBarGap;
              if (self.does.length) drawBarWords(self, self.does, self.font, MVAccent(), left);
              NSImage *tail = [self tail];
              if (tail) drawBarMark(self, tail, NSWidth(self.bounds) - kBarSide - tail.size.width);
            });
}

- (void)drawFocusRingMask {
  [barPill(self, self.high) fill];
}

- (NSRect)focusRingMaskBounds {
  return self.bounds;
}

- (nullable id)accessibilityValue {
  return @(self.state == NSControlStateValueOn);
}

@end

@implementation MVBarAct

+ (instancetype)actNamed:(NSString *)name symbol:(NSString *)symbol words:(NSString *)words target:(id)target action:(SEL)action {
  MVBarAct *act = [self chipNamed:name words:words tip:words target:target action:action];
  act.buttonType = NSButtonTypeMomentaryPushIn;
  act.symbol = symbol;
  [act setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  return act;
}

- (void)setBrief:(BOOL)brief {
  if (brief == _brief) return;
  _brief = brief;
  [self invalidateIntrinsicContentSize];
  self.needsDisplay = YES;
}

- (NSString *)words {
  return _brief ? @"" : self.title;
}

- (NSFont *)font {
  return toolFont();
}

- (CGFloat)high {
  return kBarHigh;
}

- (CGFloat)markSize {
  return kToolMark;
}

/// As the system's own toolbar has them: words in the main ink, whatever its mark says.
- (NSColor *)wordsInk {
  return MVInkColor();
}

- (NSColor *)countInk {
  return MVQuietColor();
}

@end

@implementation MVScopeMenu

+ (instancetype)menuNamed:(NSString *)name words:(NSString *)words tip:(NSString *)tip {
  MVScopeMenu *chip = [self chipNamed:name words:words tip:tip target:self action:@selector(open:)];
  chip->_list = [[NSMenu alloc] initWithTitle:words];
  chip->_name = [words copy];
  chip.target = chip;
  // as every menu of the system's: open while the button is down
  [chip sendActionOn:NSEventMaskLeftMouseDown];
  return chip;
}

- (nullable NSImage *)tail {
  return MVSymbol(_choice ? @"xmark.circle.fill" : @"chevron.down", MVQuietColor(), (_choice ? 11 : 8) * MVPaneTextScale(), NSFontWeightSemibold);
}

/// A chosen one is on, by its name and what is chosen.
- (void)setChoice:(NSString *)choice {
  if (choice == _choice || [choice isEqual:_choice]) return;
  _choice = [choice copy];
  self.title = !choice ? _name : _name.length ? [NSString stringWithFormat:@"%@ %@", _name, choice]
                                              : choice;
  self.state = choice ? NSControlStateValueOn : NSControlStateValueOff;
}

- (void)clear {
  if (self.onClear) self.onClear();
}

/// A press on its mark clears what is chosen, and one anywhere else on it opens its menu. A window behind for a test
/// opens none: it would hold a person's mouse.
- (void)open:(id)sender {
  self.state = _choice ? NSControlStateValueOn : NSControlStateValueOff;
  NSEvent *event = NSApp.currentEvent;
  BOOL pressed = event.type == NSEventTypeLeftMouseDown && event.window == self.window;
  if (_choice && pressed && [self convertPoint:event.locationInWindow fromView:nil].x > NSWidth(self.bounds) - 2 * kBarSide - [self tail].size.width) return [self clear];
  if (self.onOpen) return self.onOpen();
  if (!MVPlaceIsBehind()) [_list popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, self.isFlipped ? NSHeight(self.bounds) + 4 : -4) inView:self];
}

/// Delete clears what is chosen, as a press on its mark does.
- (void)keyDown:(NSEvent *)event {
  NSString *key = event.charactersIgnoringModifiers;
  unichar pressed = key.length ? [key characterAtIndex:0] : 0;
  if (_choice && (pressed == NSDeleteCharacter || pressed == NSDeleteFunctionKey)) return [self clear];
  [super keyDown:event];
}

- (NSAccessibilityRole)accessibilityRole {
  // one that opens a form says the value it holds, to be changed there: no command
  return self.onOpen ? NSAccessibilityPopUpButtonRole : NSAccessibilityMenuButtonRole;
}

- (NSArray<NSAccessibilityCustomAction *> *)accessibilityCustomActions {
  if (!_choice) return @[];
  return @[[[NSAccessibilityCustomAction alloc] initWithName:MVWord(@"Clear") target:self selector:@selector(clearSaid)]];
}

- (BOOL)clearSaid {
  [self clear];
  return YES;
}

- (nullable id)accessibilityValue {
  return self.onOpen ? self.toolTip ?: _choice : nil;
}

- (BOOL)accessibilityPerformShowMenu {
  [self open:nil];
  return YES;
}

@end
