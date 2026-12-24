// A choice of one section among a few, as the Inspector's and the Network pane's heads offer it: each section found by
// its name as a real click finds it, saying to VoiceOver how many it holds, and its words whole in the room it is given.
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kBand = 28, kSmallBand = 24, kTrack = 0.09;

/// One section of a choice: its name, and how many it holds where that is known.
@interface MVSegmentButton : MVBarButton
@property(nonatomic) BOOL chosen, small;
@property(nonatomic, copy, nullable) NSString *count;
@end

@implementation MVSegmentButton

/// VoiceOver meets a button's cell, never the button, and heard each section as a plain button with no name: the cell
/// says what the button does.
- (void)tellCell {
  self.cell.accessibilityRole = self.accessibilityRole;
  self.cell.accessibilityLabel = self.accessibilityLabel;
  self.cell.accessibilityValue = self.accessibilityValue;
}

- (void)setChosen:(BOOL)chosen {
  _chosen = chosen;
  [self tellCell];
  self.needsDisplay = YES;
}

- (void)setCount:(NSString *)count {
  _count = [count copy];
  [self tellCell];
  [self invalidateIntrinsicContentSize];
  self.needsDisplay = YES;
}

- (NSAttributedString *)wordsBold:(BOOL)bold {
  CGFloat size = _small ? 12 : 13;
  NSMutableAttributedString *words = [[NSMutableAttributedString alloc] initWithString:self.title attributes:@{NSFontAttributeName: [NSFont systemFontOfSize:size weight:bold ? NSFontWeightSemibold : NSFontWeightMedium], NSForegroundColorAttributeName: _chosen ? MVInkColor() : MVQuietColor()}];
  if (_count.length) [words appendAttributedString:[[NSAttributedString alloc] initWithString:[@"  " stringByAppendingString:_count] attributes:@{NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightRegular], NSForegroundColorAttributeName: MVQuietColor()}]];
  return words;
}

- (NSBezierPath *)pill {
  NSRect pill = NSInsetRect(self.bounds, 2, 2);
  return [NSBezierPath bezierPathWithRoundedRect:pill xRadius:NSHeight(pill) / 2 yRadius:NSHeight(pill) / 2];
}

- (void)drawRect:(NSRect)dirty {
  if (_chosen) {
    [[NSColor colorWithWhite:1 alpha:MVIsDark(self.effectiveAppearance) ? 0.16 : 0.8] setFill];
    [self.pill fill];
  }
  NSAttributedString *words = [self wordsBold:_chosen];
  NSSize size = words.size;
  [words drawAtPoint:NSMakePoint(round(NSMidX(self.bounds) - size.width / 2), round(NSMidY(self.bounds) - size.height / 2))];
}

/// As wide as its words chosen, the boldest they stand: a choice never takes a section past its share.
- (NSSize)intrinsicContentSize {
  return NSMakeSize(ceil([self wordsBold:YES].size.width) + 16, _small ? kSmallBand : kBand);
}

/// The keyboard's focus rings the pill the section chosen stands in.
- (void)drawFocusRingMask {
  [self.pill fill];
}

- (NSRect)focusRingMaskBounds {
  return self.bounds;
}

/// A tab stops on the section chosen only, and the arrows go among the rest, as on a radio group.
- (BOOL)canBecomeKeyView {
  return _chosen && super.canBecomeKeyView;
}

- (NSAccessibilityRole)accessibilityRole {
  return NSAccessibilityRadioButtonRole;
}

- (id)accessibilityValue {
  return @(_chosen);
}

- (NSString *)accessibilityLabel {
  return _count.length ? [NSString stringWithFormat:@"%@, %@", self.title, _count] : self.title;
}

@end

@implementation MVSegments {
  NSArray<MVSegmentButton *> *_buttons;
  NSStackView *_row;
}

- (instancetype)initWithNames:(NSArray<NSString *> *)names titles:(NSArray<NSString *> *)titles small:(BOOL)small {
  if ((self = [super initWithFrame:NSZeroRect])) {
    NSMutableArray<MVSegmentButton *> *buttons = [NSMutableArray array];
    [names enumerateObjectsUsingBlock:^(NSString *name, NSUInteger at, __unused BOOL *stop) {
      MVSegmentButton *button = MVMadeButton(MVSegmentButton.class, MVWord(titles[at]), self, @selector(pressed:));
      button.identifier = name;
      button.bordered = NO;
      button.tag = (NSInteger)at;
      button.small = small;
      button.chosen = at == 0;
      [buttons addObject:button];
    }];
    _buttons = buttons;
    NSStackView *row = _row = [NSStackView stackViewWithViews:buttons];
    row.distribution = NSStackViewDistributionFillEqually;
    row.spacing = 0;
    // as wide as the pane gives it, and below what holds the Inspector's width: its words never widen the pane, the
    // shares chosen as it is laid out keep them whole
    [row setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    for (NSView *button in buttons) {
      [button setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
      [button setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow - 1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    }
    row.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:row];
    self.wantsLayer = YES;
    self.layer.cornerRadius = (small ? kSmallBand : kBand) / 2;
    [NSLayoutConstraint activateConstraints:@[
      [self.heightAnchor constraintEqualToConstant:small ? kSmallBand : kBand],
      [row.topAnchor constraintEqualToAnchor:self.topAnchor],
      [row.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
      [row.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [row.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
    ]];
    self.accessibilityRole = NSAccessibilityRadioGroupRole;
  }
  return self;
}

- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVRule(kTrack).CGColor;
}

- (BOOL)isAccessibilityElement {
  return YES;
}

/// Equal shares where the widest section's words fit in one, and else each its words' share: in Turkish at the
/// Inspector's least, Erişilebilirlik took Screen's three 3 points past theirs.
- (void)layout {
  CGFloat widest = 0, shown = 0;
  for (MVSegmentButton *button in _buttons) {
    if (button.hidden) continue;
    widest = MAX(widest, button.intrinsicContentSize.width);
    shown++;
  }
  NSStackViewDistribution way = NSWidth(self.bounds) >= widest * shown - 0.5 ? NSStackViewDistributionFillEqually : NSStackViewDistributionFillProportionally;
  if (_row.distribution != way) _row.distribution = way;
  [super layout];
}

/// The arrows move the choice to the section offered beside it, and the keyboard's focus with it, as a radio group's.
- (void)keyDown:(NSEvent *)event {
  NSString *keys = event.charactersIgnoringModifiers;
  unichar key = keys.length ? [keys characterAtIndex:0] : 0;
  if (key != NSLeftArrowFunctionKey && key != NSRightArrowFunctionKey) return [super keyDown:event];
  NSInteger by = key == NSRightArrowFunctionKey ? 1 : -1;
  for (NSInteger at = _chosen + by; at >= 0 && at < (NSInteger)_buttons.count; at += by) {
    MVSegmentButton *next = _buttons[(NSUInteger)at];
    if (next.hidden) continue;
    [self pressed:next];
    [self.window makeFirstResponder:next];
    return;
  }
}

- (void)setChosen:(NSInteger)chosen {
  _chosen = chosen;
  for (MVSegmentButton *button in _buttons) button.chosen = button.tag == chosen;
}

- (void)setCount:(nullable NSString *)count at:(NSInteger)at {
  if (at >= 0 && at < (NSInteger)_buttons.count) _buttons[(NSUInteger)at].count = count;
  self.needsLayout = YES;
}

- (void)setShown:(BOOL)shown at:(NSInteger)at {
  if (at >= 0 && at < (NSInteger)_buttons.count) _buttons[(NSUInteger)at].hidden = !shown;
  self.needsLayout = YES;
}

- (void)pressed:(NSButton *)sender {
  if (sender.tag == _chosen) return;
  self.chosen = sender.tag;
  if (self.onChoose) self.onChoose(sender.tag);
}

@end
