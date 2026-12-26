// The head every Inspector pane wears, and the foot its primary action stands in: the same line of state, the same
// Refresh and the same band in each, where each had its own. Words of a pane, and a heading over them, are made here too.
#import "PaneHead.h"
#import "Words.h"

/// The Inspector's width, less what it leaves at its sides: the most the line is measured at.
static const CGFloat kLineWide = 288;
/// Refresh's symbol, and the room it and the space before it take of the words beside it.
static const CGFloat kRefreshSize = 14, kRefreshRoom = 32, kFirstLineIn = 5;

NSTextField *MVPaneNote(NSString *text) {
  return MVWrappedText(text, MVStyleSub);
}

NSTextField *MVPaneHeading(NSString *text) {
  return MVText(text, MVStyleHeading);
}

/// Room that is no height of its own, and gives itself up before anything else in its column.
@interface MVGapView : NSView
@end

@implementation MVGapView
- (NSSize)intrinsicContentSize {
  return NSMakeSize(NSViewNoIntrinsicMetric, 0);
}
@end

NSTextField *MVHintIn(NSView *card) {
  NSTextField *hint = MVPaneNote(@"");
  hint.alignment = NSTextAlignmentCenter;
  hint.translatesAutoresizingMaskIntoConstraints = NO;
  [card addSubview:hint];
  [NSLayoutConstraint activateConstraints:@[
    [hint.centerXAnchor constraintEqualToAnchor:card.centerXAnchor],
    [hint.centerYAnchor constraintEqualToAnchor:card.centerYAnchor],
    [hint.widthAnchor constraintLessThanOrEqualToAnchor:card.widthAnchor
                                               constant:-24],
  ]];
  return hint;
}

NSView *MVPaneGap(void) {
  NSView *gap = [MVGapView new];
  // a list that takes the room takes it first; with none shown, what follows still stands at the pane's foot
  [gap setContentHuggingPriority:2 forOrientation:NSLayoutConstraintOrientationVertical];
  return gap;
}

NSStackView *MVPaneFoot(NSArray<NSView *> *leading, NSArray<NSView *> *trailing) {
  NSStackView *foot = [NSStackView stackViewWithViews:@[]];
  foot.spacing = 8;
  for (NSView *view in leading) [foot addView:view inGravity:NSStackViewGravityLeading];
  for (NSView *view in trailing) [foot addView:view inGravity:NSStackViewGravityTrailing];
  // as wide as the column, each control its own width: the room between them is what is left
  [foot setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  return foot;
}

NSSearchField *MVPaneFilter(NSString *name, NSString *label, id target, SEL action) {
  NSSearchField *field = [NSSearchField new];
  field.identifier = name;
  field.placeholderAttributedString = [[NSAttributedString alloc] initWithString:MVWord(@"Filter") attributes:@{NSForegroundColorAttributeName: MVQuietColor(), NSFontAttributeName: field.font}];
  field.accessibilityLabel = MVWord(label);
  field.target = target;
  field.action = action;
  return field;
}

@implementation MVRoomSplit
- (CGFloat)dividerThickness {
  return 8;
}

- (void)drawDividerInRect:(NSRect)rect {
}
@end

@implementation MVPaneHead {
  MVAnswerView *_band;
  /// The column the head's words stand in: the head itself, or one beside Refresh.
  __weak NSStackView *_words;
}

- (instancetype)initSaying:(NSString *)words refresh:(nullable NSString *)name target:(nullable id)target action:(nullable SEL)action {
  NSTextField *line = MVPaneNote(words);
  // said whole, on as many lines as it takes at the width the pane has, as scroll bars that always show leave it less
  line.maximumNumberOfLines = 0;
  MVHoldContent(line);
  MVWrapsAtItsWidth(line, name ? kLineWide - kRefreshRoom : kLineWide);
  return [self initWithLine:line refresh:name target:target action:action];
}

- (instancetype)initWithLine:(NSTextField *)line refresh:(nullable NSString *)name target:(nullable id)target action:(nullable SEL)action {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _line = line;
    self.translatesAutoresizingMaskIntoConstraints = NO;
    self.orientation = NSUserInterfaceLayoutOrientationVertical;
    self.alignment = NSLayoutAttributeWidth;
    self.spacing = 6;
    [line setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _words = self;
    if (name) {
      NSView *row = [self lineWithRefresh:[MVSymbolButton buttonNamed:name symbol:@"arrow.clockwise" size:kRefreshSize label:@"Refresh" target:target action:action]];
      [self addArrangedSubview:row];
      // said, as a pane's column holds a head to its own width no harder than words hold to theirs: the row stood at the far
      // edge, as wide as its words
      [row.widthAnchor constraintEqualToAnchor:self.widthAnchor].active = YES;
    }
    [_words addArrangedSubview:line];
    [self standLine];
  }
  return self;
}

/// The first line stands at one height in every pane, with Refresh beside it or none, and takes no room while it says
/// nothing.
- (void)standLine {
  _line.hidden = !_line.stringValue.length;
  self.edgeInsets = NSEdgeInsetsMake(_refresh || _line.hidden ? 0 : kFirstLineIn, 0, 0, 0);
}

/// Refresh at the end of the head's first line, its middle at the line's, and a column for the words, each line of which
/// ends short of it.
- (NSView *)lineWithRefresh:(MVSymbolButton *)refresh {
  _refresh = refresh;
  NSStackView *words = [NSStackView stackViewWithViews:@[]];
  words.orientation = NSUserInterfaceLayoutOrientationVertical;
  words.alignment = NSLayoutAttributeWidth;
  words.spacing = 2;
  NSView *row = [NSView new];
  for (NSView *part in @[words, refresh]) {
    part.translatesAutoresizingMaskIntoConstraints = NO;
    [row addSubview:part];
  }
  NSLayoutConstraint *foot = [row.bottomAnchor constraintEqualToAnchor:words.bottomAnchor];
  foot.priority = NSLayoutPriorityDefaultHigh;
  [NSLayoutConstraint activateConstraints:@[
    [words.topAnchor constraintEqualToAnchor:row.topAnchor
                                    constant:kFirstLineIn],
    [words.leadingAnchor constraintEqualToAnchor:row.leadingAnchor],
    [words.trailingAnchor constraintEqualToAnchor:refresh.leadingAnchor
                                         constant:-8],
    [refresh.topAnchor constraintEqualToAnchor:row.topAnchor],
    [refresh.trailingAnchor constraintEqualToAnchor:row.trailingAnchor],
    [row.bottomAnchor constraintGreaterThanOrEqualToAnchor:words.bottomAnchor],
    [row.bottomAnchor constraintGreaterThanOrEqualToAnchor:refresh.bottomAnchor],
    foot,
  ]];
  _words = words;
  return row;
}

- (void)lead:(NSTextField *)words {
  MVHoldContent(words);
  MVWrapsAtItsWidth(words, _refresh ? kLineWide - kRefreshRoom : kLineWide);
  [words setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  [_words insertArrangedSubview:words atIndex:0];
}

- (MVAnswerView *)band {
  if (_band) return _band;
  // made as it first says something: a pane's first show pays for no band it has nothing to say in. Hidden, it takes
  // no room under the line
  _band = [MVAnswerView new];
  [self addArrangedSubview:_band];
  return _band;
}

- (void)say:(NSString *)words {
  if ([_line.stringValue isEqual:words]) return;
  _line.stringValue = words;
  [self standLine];
}

- (NSString *)said {
  return _line.stringValue;
}

- (void)tell:(NSString *)words what:(NSString *)what tone:(MVAnswerTone)tone {
  [self.band tell:words what:what tone:tone];
}

- (void)show:(NSDictionary *)answer {
  [self.band show:answer];
}

- (void)clear {
  // a band never made has said nothing to take back, and is not made to say nothing
  [_band clear];
}

- (void)clearTone:(MVAnswerTone)tone {
  if (!_band.hidden && _band.tone == tone) [_band clear];
}

- (BOOL)canRefresh {
  return _refresh && _refresh.enabled && !_refresh.hidden;
}

- (void)refreshNow {
  if (self.canRefresh) [NSApp sendAction:_refresh.action to:_refresh.target from:_refresh];
}

@end
