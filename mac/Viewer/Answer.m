// What a send pane asks of the parent, and what an op answered it as it comes: a line of progress while it runs, then what
// it did, or why not and what to do. The words are the op's own, as an agent reads them, and nothing of a refusal is cut.
#import "Place.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"

static const double kMark = 13, kSlide = 8;
// the Inspector's words, less the mark beside them
static const double kWordsWide = 264;
static NSString *const kSending = @"arrow.up.forward.circle";

/// Words that wrap to as many lines as they take, and can be selected to copy.
static NSTextField *wrapped(MVStyle style) {
  NSTextField *field = MVWrappedText(@"", style);
  field.maximumNumberOfLines = 0;
  // at the width the band is given, where that is less: under a pane's head beside scroll bars that always show, a
  // refusal measured at the most was cut at its last line
  MVWrapsAtItsWidth(field, kWordsWide);
  field.selectable = YES;
  // an answer names a link, an app or a token's kind as the op does: its words are said by what is shown, and kept
  MVHoldContent(field);
  return field;
}

static NSTextField *sendField(Class kind, NSString *name, NSString *placeholder, NSString *label, id target, SEL action) {
  NSTextField *field = [kind textFieldWithString:@""];
  field.identifier = name;
  field.placeholderString = MVWord(placeholder);
  field.accessibilityLabel = MVWord(label);
  field.cell.sendsActionOnEndEditing = NO;
  field.target = target;
  field.action = action;
  return field;
}

NSTextField *MVSendField(NSString *name, NSString *placeholder, NSString *label, id target, SEL action) {
  return sendField(NSTextField.class, name, placeholder, label, target, action);
}

NSSecureTextField *MVSecretField(NSString *name, NSString *placeholder, NSString *label, id target, SEL action) {
  return (NSSecureTextField *)sendField(NSSecureTextField.class, name, placeholder, label, target, action);
}

void MVPaneSend(NSView<MVAsks> *pane, NSDictionary *message) {
  if (pane.onSend) return pane.onSend(message);
  MVEmitFrom(pane, message);
}

void MVPaneWatch(NSView<MVAsks> *pane, NSString *name, BOOL on, NSString *_Nullable level) {
  NSMutableDictionary *message = [@{@"op": @"paneWatch",
                                    @"pane": name,
                                    @"on": @(on)} mutableCopy];
  if (level) message[@"level"] = level;
  MVPaneSend(pane, message);
}

NSStackView *MVPaneStack(NSArray<NSView *> *views, CGFloat spacing) {
  NSStackView *stack = [NSStackView stackViewWithViews:views];
  stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  stack.alignment = NSLayoutAttributeWidth;
  stack.spacing = spacing;
  // each takes the column's width, words and a control too, which keep to their own and stand off its edge otherwise; as a
  // view's own priority, it outlasts a hidden view's leaving the column and coming back
  for (NSView *view in views) {
    [view setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    // a row of its own hugs by the stack's priority, not the view's
    if ([view isKindOfClass:NSStackView.class]) [(NSStackView *)view setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  }
  return stack;
}

NSStackView *MVPaneRow(NSArray<NSView *> *views) {
  NSStackView *row = [NSStackView stackViewWithViews:views];
  row.distribution = NSStackViewDistributionFillEqually;
  row.spacing = 6;
  // a capsule keeps to its words otherwise, and the row stands short of the pane's edge
  for (NSView *view in views) [view setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  return row;
}

NSStackView *MVPaneOwnWidth(NSView *view) {
  NSStackView *row = [NSStackView stackViewWithViews:@[view]];
  // a stack hugs by a priority of its own, not the view's: the room past the words is the row's
  [row setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  return row;
}

NSStackView *MVPaneFill(NSView *pane, NSArray<NSView *> *views, CGFloat spacing) {
  NSStackView *stack = MVPaneStack(views, spacing);
  stack.translatesAutoresizingMaskIntoConstraints = NO;
  [pane addSubview:stack];
  [NSLayoutConstraint activateConstraints:@[
    [stack.topAnchor constraintEqualToAnchor:pane.topAnchor],
    [stack.bottomAnchor constraintEqualToAnchor:pane.bottomAnchor],
    [stack.leadingAnchor constraintEqualToAnchor:pane.leadingAnchor],
    [stack.trailingAnchor constraintEqualToAnchor:pane.trailingAnchor],
  ]];
  return stack;
}

/// A pane's column, from its top.
@interface MVPaneColumn : NSView
@end

@implementation MVPaneColumn
- (BOOL)isFlipped {
  return YES;
}
@end

NSScrollView *MVPaneScroll(NSView *column) {
  NSScrollView *scroll = [NSScrollView new];
  scroll.drawsBackground = NO;
  scroll.hasVerticalScroller = YES;
  scroll.autohidesScrollers = YES;
  NSView *page = [MVPaneColumn new];
  page.translatesAutoresizingMaskIntoConstraints = NO;
  column.translatesAutoresizingMaskIntoConstraints = NO;
  [page addSubview:column];
  scroll.documentView = page;
  NSClipView *clip = scroll.contentView;
  [NSLayoutConstraint activateConstraints:@[
    [page.topAnchor constraintEqualToAnchor:clip.topAnchor],
    [page.leadingAnchor constraintEqualToAnchor:clip.leadingAnchor],
    [page.widthAnchor constraintEqualToAnchor:clip.widthAnchor],
    [column.topAnchor constraintEqualToAnchor:page.topAnchor],
    [column.leadingAnchor constraintEqualToAnchor:page.leadingAnchor],
    [column.trailingAnchor constraintEqualToAnchor:page.trailingAnchor],
    [column.bottomAnchor constraintEqualToAnchor:page.bottomAnchor],
  ]];
  return scroll;
}

/// An answer's words under a key; none where what stands there is of another kind.
static NSString *wordsIn(NSDictionary *m, NSString *key) {
  return [m[key] isKindOfClass:NSString.class] ? m[key] : @"";
}

@implementation MVAnswerView {
  NSTextField *_words, *_what;
  MVInk *_mark;
  NSStackView *_lines;
  /// A send that takes long: its spinner and its time in the mark's place, made the first time one is sent.
  MVWaitView *_wait;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _mark = [[MVInk alloc] initWithSymbol:kSending color:MVQuietColor() size:kMark];
    _words = wrapped(MVStyleBody);
    _what = wrapped(MVStyleNote);
    _lines = [NSStackView stackViewWithViews:@[_words, _what]];
    _lines.orientation = NSUserInterfaceLayoutOrientationVertical;
    _lines.alignment = NSLayoutAttributeLeading;
    _lines.spacing = 2;
    // the mark keeps its width, and the words take the rest
    [_mark.widthAnchor constraintEqualToConstant:kMark + 4].active = YES;
    [_lines setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [self addArrangedSubview:_mark];
    [self addArrangedSubview:_lines];
    self.alignment = NSLayoutAttributeTop;
    self.hidden = YES;
    _widest = kWordsWide;
  }
  return self;
}

- (void)setWidest:(CGFloat)widest {
  _widest = widest;
  for (NSTextField *field in @[_words, _what]) MVWrapsAtItsWidth(field, widest);
}

- (void)say:(NSString *)words what:(NSString *)what symbol:(NSString *)symbol color:(NSColor *)color {
  self.hidden = NO;
  [_mark paint:symbol color:color];
  _words.stringValue = words;
  _what.stringValue = what;
  _what.hidden = !what.length;
  // a send with its time keeps its spinner and its clock through each line of progress, and gives way to the answer
  BOOL waits = _waiting && _wait.since;
  if (waits) _wait.words = words;
  _wait.hidden = !waits;
  _mark.hidden = _lines.hidden = waits;
}

- (void)sending:(NSString *)words {
  [self sending:words since:nil];
}

- (void)sending:(NSString *)words since:(NSDate *)since {
  _waiting = YES;
  if (since && !_wait) {
    _wait = MVNewWait(MVStyleBody, kWordsWide);
    [self addArrangedSubview:_wait];
  }
  _wait.since = since;
  [self say:words what:@"" symbol:kSending color:MVQuietColor()];
}

- (void)show:(NSDictionary *)m {
  if (m[@"line"] && _waiting) [self say:MVSentence(wordsIn(m, @"line")) what:@"" symbol:kSending color:MVQuietColor()];
  // one of another kind says no more than none does: a null there ended the app
  NSNumber *ok = [m[@"ok"] isKindOfClass:NSNumber.class] ? m[@"ok"] : nil;
  if (!ok) return;
  BOOL caution = [m[@"caution"] isKindOfClass:NSNumber.class] && [m[@"caution"] boolValue];
  MVAnswerTone tone = !ok.boolValue ? MVAnswerFailed : caution ? MVAnswerCaution
                                                               : MVAnswerDone;
  [self tell:MVSentence(wordsIn(m, @"text")) what:MVSentence(wordsIn(m, @"hint")) tone:tone];
}

- (void)tell:(NSString *)words what:(NSString *)what tone:(MVAnswerTone)tone {
  BOOL same = !self.hidden && !_waiting && tone == _tone && [words isEqual:_words.stringValue] && [what isEqual:_what.stringValue];
  _waiting = NO;
  _tone = tone;
  _caution = tone == MVAnswerCaution;
  if (same) return;
  // a state has its symbol and its words as well as its colour: done with nothing to show for it is no success, and a
  // person's own doing is no alarm
  NSString *const symbols[] = {@"checkmark.circle.fill", @"exclamationmark.triangle.fill", @"exclamationmark.triangle.fill", @"info.circle"};
  NSColor *color = tone == MVAnswerDone ? MVGreen() : tone == MVAnswerCaution ? MVMarkAmber()
                                                  : tone == MVAnswerFailed    ? MVRed()
                                                                              : MVQuietColor();
  [self say:words what:what symbol:symbols[tone] color:color];
  MVSlideIn(self, kSlide);
  MVAnnounce(_what.stringValue.length ? [NSString stringWithFormat:@"%@. %@", _words.stringValue, _what.stringValue] : _words.stringValue);
}

- (void)clear {
  _waiting = NO;
  _caution = NO;
  self.hidden = YES;
}

- (NSString *)said {
  return self.hidden ? @"" : _words.stringValue;
}

- (NSString *)hint {
  return _what.stringValue;
}

@end
