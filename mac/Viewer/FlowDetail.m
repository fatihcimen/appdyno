// What a failed replay said, under Show Details in the Flow pane: the run's own words, with the file's path and lines,
// said as it said them, in a room of their own that scrolls, and that a short window takes before the steps' rows.
#import "Choices.h"
#import "FlowPane.h"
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
    // changes its text system then, which falls at its making and not in the Show Details click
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
