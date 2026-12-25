// What a failed replay said, under Details in the Flow pane: the run's own words, with the file's path and lines, said as
// it said them, in a room of their own that scrolls, and that a short window takes before the steps' rows. Beside the fold,
// the button that goes on from the step it failed at.
#import "Choices.h"
#import "FlowPane.h"
#import "FoldButton.h"
#import "PaneHead.h"
#import "Place.h"
#import "Words.h"

/// The lines a short window leaves it, the rest a scroll away: held whole, its lines squeezed the steps under it to
/// less than a row in a window 520 points tall.
static const CGFloat kLeastLines = 2;

@implementation MVFlowDetail {
  NSTextView *_text;
  NSLayoutConstraint *_least;
  /// The width its lines were last laid at.
  CGFloat _wide;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    // a text view as a scroll view's own is made: as wide as its room, and as tall as its lines
    _text = [NSTextView scrollableTextView].documentView;
    self.documentView = _text;
    _text.frame = self.contentView.bounds;
    _text.editable = NO;
    _text.selectable = YES;
    // nobody rewrites what a run said: Writing Tools, asked of each text view as it is laid out, held a pane's first show
    if (@available(macOS 15.0, *)) _text.writingToolsBehavior = NSWritingToolsBehaviorNone;
    _text.drawsBackground = NO;
    _text.font = [NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular];
    _text.textColor = MVQuietColor();
    _text.accessibilityLabel = MVWord(@"What the replay said");
    // its words stand at the column's edges, as the lines above them do
    _text.textContainerInset = NSZeroSize;
    _text.textContainer.lineFragmentPadding = 0;
    // its lines are measured by its layout manager, asked for here while it is empty: a text view first asked for one
    // changes its text system then, which falls at its making and not in the click on Details
    [_text.layoutManager ensureLayoutForTextContainer:_text.textContainer];
    self.drawsBackground = NO;
    self.hasVerticalScroller = YES;
    self.autohidesScrollers = YES;
    // as tall as its lines until a short window takes it, the window's own height kept before it
    [self setContentCompressionResistancePriority:NSLayoutPriorityDragThatCannotResizeWindow + 5 forOrientation:NSLayoutConstraintOrientationVertical];
    [self setContentHuggingPriority:NSLayoutPriorityDefaultHigh forOrientation:NSLayoutConstraintOrientationVertical];
    _least = [self.heightAnchor constraintGreaterThanOrEqualToConstant:0];
    _least.active = YES;
  }
  return self;
}

- (NSString *)said {
  return _text.string;
}

- (void)setSaid:(NSString *)said {
  // the same words leave what is chosen of them and where they stand scrolled as they are
  if ([said isEqual:_text.string]) return;
  _text.string = said;
  [self invalidateIntrinsicContentSize];
}

/// Its lines, laid at the text's width.
- (CGFloat)linesHigh {
  if (!_text.string.length || NSWidth(_text.frame) < 1) return 0;
  [_text.layoutManager ensureLayoutForTextContainer:_text.textContainer];
  return ceil(NSHeight([_text.layoutManager usedRectForTextContainer:_text.textContainer]));
}

- (NSSize)intrinsicContentSize {
  return NSMakeSize(NSViewNoIntrinsicMetric, [self linesHigh]);
}

/// The least it keeps, its first lines, set as its lines are.
- (void)updateConstraints {
  _least.constant = MIN([self linesHigh], kLeastLines * MVLineHeight(_text.font));
  [super updateConstraints];
}

/// Its words wrap at the text's width, which its own width and a scroll bar coming or going set: there they are laid anew.
- (void)tile {
  [super tile];
  if (NSWidth(_text.frame) == _wide) return;
  _wide = NSWidth(_text.frame);
  [self invalidateIntrinsicContentSize];
}

@end

@implementation MVFlowFailure {
  MVFoldButton *_fold;
  NSButton *_again;
  /// What hears the fold turn: it holds this view, so this one does not hold it.
  __weak id _target;
  SEL _folded;
}

- (instancetype)initWithTarget:(id)target again:(SEL)again folded:(SEL)folded {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _fold = [MVFoldButton foldNamed:@"replayDetails" target:self action:@selector(turned:)];
    // its words are part of it: a person presses them as they do the mark beside them
    _fold.title = _fold.alternateTitle = MVWord(@"Details");
    _fold.accessibilityLabel = _fold.title;
    _fold.font = [NSFont systemFontOfSize:12];
    _fold.imagePosition = NSImageLeading;
    _fold.imageHugsTitle = YES;
    _again = MVPlaceButton(@"Replay From Step %@", @"replayFrom", target, again);
    _again.toolTip = MVWord(@"Goes on from there, on the screen the device is on");
    _target = target;
    _folded = folded;
    _detail = [MVFlowDetail new];
    self.orientation = NSUserInterfaceLayoutOrientationVertical;
    self.alignment = NSLayoutAttributeWidth;
    self.spacing = 6;
    [self addArrangedSubview:MVPaneFoot(@[_fold], @[_again])];
    [self addArrangedSubview:_detail];
    [self say:@"" from:0];
  }
  return self;
}

- (void)say:(NSString *)said from:(NSInteger)step {
  if (![said isEqual:_detail.said]) _fold.state = NSControlStateValueOff;
  _detail.said = said;
  _step = step;
  _again.title = MVFormat(@"Replay From Step %@", @[@(step).stringValue]);
  _again.hidden = step < 1;
  self.hidden = !said.length;
  _detail.hidden = !self.open;
}

- (BOOL)open {
  return _fold.state == NSControlStateValueOn && _detail.said.length;
}

- (void)turned:(id)sender {
  _detail.hidden = !self.open;
  [NSApp sendAction:_folded to:_target from:self];
}

@end
