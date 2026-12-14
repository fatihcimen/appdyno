// Parts the panes share, each checked by itself: an empty card as tall as its lines at the width it is given.
#import "PaneHead.h"
#import "Place.h"
#import "SelfTest.h"

/// A window never shown, its content `wide` points across, holding `view` from its top edge to edge.
static NSWindow *holding(NSView *view, CGFloat wide) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, wide, 400) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:YES];
  window.releasedWhenClosed = NO;
  view.translatesAutoresizingMaskIntoConstraints = NO;
  [window.contentView addSubview:view];
  [NSLayoutConstraint activateConstraints:@[
    [view.topAnchor constraintEqualToAnchor:window.contentView.topAnchor],
    [view.leadingAnchor constraintEqualToAnchor:window.contentView.leadingAnchor],
    [view.trailingAnchor constraintEqualToAnchor:window.contentView.trailingAnchor],
  ]];
  [window layoutIfNeeded];
  return window;
}

/// One line in a pane wider than the Inspector's least, with no blank band under it; many in a narrow one, none cut.
static void checkEmptyCard(void) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL ok = YES;
  for (NSArray *one in @[@[@"No apps of your own on this device yet.", @500], @[@"Nothing yet. Ask an AI client to use this device: each thing it does is listed here, newest first.", @240]]) {
    NSView *card = MVEmptyCard(@"info.circle", one[0]);
    NSWindow *window = holding(card, [one[1] doubleValue]);
    NSTextField *note = MVFirstWords(card);
    CGFloat needs = ceil([note.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(note.frame), CGFLOAT_MAX)].height);
    NSMutableArray<NSString *> *cut = [NSMutableArray array];
    MVWordsCut(card, card, cut);
    // the card's insets are its own, 10 points over and under its line
    CGFloat band = NSHeight(card.frame) - 2 * 10 - NSHeight(note.frame);
    ok = ok && fabs(NSHeight(note.frame) - needs) <= 1 && band <= 1 && !cut.count;
    [said addObject:[NSString stringWithFormat:@"at %@: words %.0f high of %.0f they need, %.0f left under them%@", one[1], NSHeight(note.frame), needs, band, cut.count ? [@", cut: " stringByAppendingString:[cut componentsJoinedByString:@"; "]] : @""]];
    [window close];
  }
  MVCheck(@"empty card: as tall as its lines at the width it is given, one line with no blank band under it, none cut", ok, [said componentsJoinedByString:@" | "]);
}

void MVCheckPaneParts(void) {
  checkEmptyCard();
}
