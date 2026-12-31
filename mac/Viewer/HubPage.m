#import "HubPage.h"
#import "Place.h"

const double MVPageApart = 24, MVPageWords = 28;

static const double kSentenceWide = 560, kUnderTitle = 4, kUnderHeading = 8, kRowTall = 10, kMark = 14, kMarkWide = 16;
/// A word's share of its row, and what is between it and what it means.
static const double kWordShare = 0.3, kWordGap = 16;
static const double kFormRow = 32, kFormInset = 4;
static const double kPointedAlpha = 0.14, kPointedOut = 12, kPointedRound = 10, kPointedSeconds = 1.6;

/// `view` in `holder`, free to be placed by what the caller says of its edges.
static void hold(NSView *holder, NSArray<NSView *> *views) {
  for (NSView *view in views) {
    view.translatesAutoresizingMaskIntoConstraints = NO;
    [holder addSubview:view];
  }
}

NSView *MVPageHead(NSString *title, NSString *sentence) {
  NSView *head = [NSView new];
  NSTextField *name = MVText(title, MVStyleHero), *says = MVParagraph(sentence, MVStyleBody);
  says.textColor = MVQuietColor();
  hold(head, @[name, says]);
  // as wide as the page, to the most a sentence reads well at: under what makes the page as wide as it is, which it held
  // to a sentence's width at the same
  NSLayoutConstraint *wide = [says.trailingAnchor constraintEqualToAnchor:head.trailingAnchor];
  wide.priority = NSLayoutPriorityDragThatCannotResizeWindow;
  [NSLayoutConstraint activateConstraints:@[
    [name.topAnchor constraintEqualToAnchor:head.topAnchor],
    [name.leadingAnchor constraintEqualToAnchor:head.leadingAnchor],
    [name.trailingAnchor constraintLessThanOrEqualToAnchor:head.trailingAnchor],
    [says.topAnchor constraintEqualToAnchor:name.bottomAnchor
                                   constant:kUnderTitle],
    [says.leadingAnchor constraintEqualToAnchor:head.leadingAnchor],
    [says.widthAnchor constraintLessThanOrEqualToConstant:kSentenceWide],
    [says.bottomAnchor constraintEqualToAnchor:head.bottomAnchor],
    wide,
  ]];
  return head;
}

NSStackView *MVPageSection(NSString *title, NSArray<NSView *> *views) {
  return MVPlaceColumn([@[MVText(title, MVStyleTitle)] arrayByAddingObjectsFromArray:views], kUnderHeading);
}

void MVFillPageRows(NSStackView *column, NSArray<NSView *> *rows, double from) {
  for (NSView *view in column.arrangedSubviews) [view removeFromSuperview];
  [rows enumerateObjectsUsingBlock:^(NSView *row, NSUInteger at, __unused BOOL *stop) {
    if (at) [column addArrangedSubview:MVIndented(MVSeparator(), from)];
    [column addArrangedSubview:row];
  }];
}

NSStackView *MVPageRows(NSArray<NSView *> *rows, double from) {
  NSStackView *column = MVPlaceColumn(@[], 0);
  MVFillPageRows(column, rows, from);
  return column;
}

NSView *MVPageMark(NSString *symbol) {
  return [[MVInk alloc] initWithSymbol:symbol color:MVQuietColor() size:kMark];
}

NSView *MVMarkedRow(NSView *mark, NSTextField *title, NSView *words) {
  NSView *row = [NSView new];
  hold(row, mark ? @[mark, words] : @[words]);
  [NSLayoutConstraint activateConstraints:@[
    [words.topAnchor constraintEqualToAnchor:row.topAnchor
                                    constant:kRowTall],
    [words.bottomAnchor constraintEqualToAnchor:row.bottomAnchor
                                       constant:-kRowTall],
    [words.leadingAnchor constraintEqualToAnchor:row.leadingAnchor
                                        constant:mark ? MVPageWords : 0],
    [words.trailingAnchor constraintEqualToAnchor:row.trailingAnchor],
  ]];
  if (mark) [NSLayoutConstraint activateConstraints:@[
    [mark.leadingAnchor constraintEqualToAnchor:row.leadingAnchor],
    [mark.widthAnchor constraintEqualToConstant:kMarkWide],
    [mark.centerYAnchor constraintEqualToAnchor:title.centerYAnchor],
  ]];
  return row;
}

NSStackView *MVPageButtons(NSArray<NSView *> *buttons) {
  NSStackView *row = [NSStackView stackViewWithViews:buttons];
  row.spacing = 8;
  return row;
}

NSButton *MVSaidOf(NSButton *button, NSString *what) {
  button.accessibilityLabel = [NSString stringWithFormat:@"%@, %@", button.title, what];
  return button;
}

NSView *MVPairRow(NSString *word, NSString *meaning) {
  NSView *row = [NSView new];
  NSTextField *name = MVParagraph(word, MVStyleStrong), *means = MVParagraph(meaning, MVStyleBody);
  hold(row, @[name, means]);
  [NSLayoutConstraint activateConstraints:@[
    [name.topAnchor constraintEqualToAnchor:row.topAnchor
                                   constant:kRowTall],
    [name.leadingAnchor constraintEqualToAnchor:row.leadingAnchor],
    [name.widthAnchor constraintEqualToAnchor:row.widthAnchor
                                   multiplier:kWordShare],
    [name.bottomAnchor constraintLessThanOrEqualToAnchor:row.bottomAnchor
                                                constant:-kRowTall],
    [means.topAnchor constraintEqualToAnchor:name.topAnchor],
    [means.leadingAnchor constraintEqualToAnchor:name.trailingAnchor
                                        constant:kWordGap],
    [means.trailingAnchor constraintEqualToAnchor:row.trailingAnchor],
    [means.bottomAnchor constraintLessThanOrEqualToAnchor:row.bottomAnchor
                                                 constant:-kRowTall],
  ]];
  // as tall as the longer of the two
  NSLayoutConstraint *tight = [row.heightAnchor constraintEqualToConstant:0];
  tight.priority = NSLayoutPriorityDefaultLow;
  tight.active = YES;
  return row;
}

NSView *MVFormRow(NSString *asks, NSArray<NSView *> *controls) {
  NSTextField *label = MVText(asks, MVStyleBody);
  [label setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  for (NSView *control in controls) {
    [control setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    // a stack holds its parts by a priority of its own
    if ([control isKindOfClass:NSStackView.class]) [(NSStackView *)control setHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  }
  NSView *row = MVPlaceRow(label, controls);
  [row.heightAnchor constraintGreaterThanOrEqualToConstant:kFormRow].active = YES;
  return row;
}

NSView *MVFormBox(NSArray<NSView *> *rows) {
  return MVCard(MVPageRows(rows, 0), kFormInset);
}

@interface MVPointedView : NSView
@end

@implementation MVPointedView
- (void)drawRect:(NSRect)dirty {
  [[MVAccent() colorWithAlphaComponent:kPointedAlpha] setFill];
  [[NSBezierPath bezierPathWithRoundedRect:self.bounds xRadius:kPointedRound yRadius:kPointedRound] fill];
}
@end

void MVPointOut(NSView *row) {
  MVPointedView *ground = [[MVPointedView alloc] initWithFrame:NSInsetRect(row.bounds, -kPointedOut, 0)];
  ground.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  ground.wantsLayer = YES;
  [row addSubview:ground positioned:NSWindowBelow relativeTo:nil];
  // where nothing may move it stands as long, and goes at once
  if (MVMoves()) MVFade(ground.layer, 1, 0, kPointedSeconds);
  __weak NSView *weak = ground;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kPointedSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [weak removeFromSuperview];
  });
}
