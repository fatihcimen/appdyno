// The Views pane's outline as a person uses it on a big app: 3,000 views read and shown, all open, within a hitch; a row
// a person closed stays closed as the screen is read again, and rows told again keep the row chosen and the scroll; a
// search shows what holds its words under the views they stand in; ⌘F into it; Face Front; the hint under the picture;
// and the split dragged, the picture keeping its least.
#import "OutlineView.h"
#import "SelfTest.h"
#import "ViewsPane.h"
#import "WindowParts.h"
#import "Words.h"

static NSDictionary *viewsRead(NSArray *views) {
  return @{@"op": @"answer",
           @"name": @"views",
           @"ok": @YES,
           @"views": views,
           @"platform": @"ios"};
}

/// Whether a line of these words shows in the view.
static BOOL says(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:words] && !view.isHiddenOrHasHiddenAncestor) return YES;
  for (NSView *inside in view.subviews)
    if (says(inside, words)) return YES;
  return NO;
}

static void search(MVViewsPane *pane, NSString *words) {
  NSSearchField *field = [pane valueForKey:@"_search"];
  field.stringValue = words;
  [NSApp sendAction:field.action to:field.target from:field];
}

/// 3,000 views read: the pane, its picture's planes and its outline, all open, shown in a pass within a hitch; read again,
/// a row a person closed stays closed; a search for a card's words shows them under their cards.
static void checkMany(MVWindow *window, MVViewsPane *pane) {
  NSArray *many = MVViewsMany(3000);
  MVOutline *tree = [pane valueForKey:@"_tree"];
  double shown = MVShownMs(window.nsWindow, ^{
    [pane show:viewsRead(many)];
  });
  NSUInteger drawn = MVViewsShown(many).count;
  MVCheck(@"views: 3,000 views read stand each as a row, all open, under the view each is in", tree.shown == drawn && drawn >= 2990, [NSString stringWithFormat:@"%lu rows for %lu drawn", (unsigned long)tree.shown, (unsigned long)drawn]);
  // a card closed, as a person closes one: read again, the same screen keeps it closed and the rest open
  MVOutlineRow *card = pane.rows[2];
  [tree.outlineView collapseItem:card];
  double again = MVShownMs(window.nsWindow, ^{
    [pane show:viewsRead(many)];
  });
  MVCheck(@"views: a view a person closed stays closed as the screen is read again, the rest open", tree.shown == drawn - 4 && ![tree.expanded containsObject:card.key] && [pane.rows[2].key isEqual:card.key], [NSString stringWithFormat:@"%lu rows", (unsigned long)tree.shown]);
  double found = MVShownMs(window.nsWindow, ^{
    search(pane, @"UIButton");
  });
  NSUInteger cards = (drawn - 2) / 5;
  MVCheck(@"views: a search shows each view of its words under the views it stands in", tree.shown == 2 + cards * 2, [NSString stringWithFormat:@"%lu rows for %lu cards", (unsigned long)tree.shown, (unsigned long)cards]);
  MVJudgeTime(@"speed: 3,000 views read, read again and searched in the Views pane, each within a hitch", shown < 100 && again < 100 && found < 100, [NSString stringWithFormat:@"shown %.1f ms, again %.1f ms, searched %.1f ms", shown, again, found]);
  search(pane, @"");
}

/// ⌘F into the search; Face Front turns the views back to face a person; the hint says what a drag and a click do; a drag
/// of the split gives the outline the picture's room down to its least.
static void checkParts(MVWindow *window, MVViewsPane *pane) {
  NSSearchField *field = [pane valueForKey:@"_search"];
  [window.nsWindow makeFirstResponder:nil];
  [window perform:@"find"];
  MVPump(0.1);
  MVCheck(@"find: with Views shown, ⌘F puts the keyboard in its search", field.currentEditor != nil && window.nsWindow.firstResponder == field.currentEditor, NSStringFromClass([window.nsWindow.firstResponder class]));
  [window.nsWindow makeFirstResponder:nil];
  [pane.scene turnTo:-28 pitch:12];
  [window pokeClick:@"viewsFront"];
  MVCheck(@"views: Face Front turns the views to face a person", pane.scene.yaw == 0 && pane.scene.pitch == 0, [NSString stringWithFormat:@"%.0f, %.0f", pane.scene.yaw, pane.scene.pitch]);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  MVWordsCut(pane, pane, cut);
  BOOL hinted = says(pane, MVWord(@"Drag to turn · Click again for the view behind"));
  MVCheck(@"views: under the picture it says what a drag and a click do, and no word of the pane is cut", hinted && !cut.count, [cut componentsJoinedByString:@" | "]);
  NSSplitView *split = [pane valueForKey:@"_split"];
  MVOutline *tree = [pane valueForKey:@"_tree"];
  [window.nsWindow layoutIfNeeded];
  CGFloat before = NSHeight(tree.frame), scene = NSHeight(pane.scene.frame);
  [split setPosition:40 ofDividerAtIndex:0];
  [window.nsWindow layoutIfNeeded];
  MVCheck(@"views: the split dragged up gives the outline the picture's room, the picture keeping its least", NSHeight(tree.frame) > before && NSHeight(pane.scene.frame) >= 120 - 1 && NSHeight(pane.scene.frame) < scene, [NSString stringWithFormat:@"outline %.0f from %.0f, picture %.0f from %.0f", NSHeight(tree.frame), before, NSHeight(pane.scene.frame), scene]);
  [split setPosition:NSMaxY(split.bounds) ofDividerAtIndex:0];
  [window.nsWindow layoutIfNeeded];
  MVCheck(@"views: dragged down, the outline keeps its least", NSHeight(tree.frame) >= 88 - 1, [NSString stringWithFormat:@"outline %.0f", NSHeight(tree.frame)]);
}

/// The same rows told again, with the card closed above still closed, as a read again tells them: the row chosen stays
/// chosen, and the outline where a person scrolled it.
static void checkToldAgain(MVWindow *window, MVViewsPane *pane) {
  MVOutline *tree = [pane valueForKey:@"_tree"];
  NSOutlineView *outline = tree.outlineView;
  [window.nsWindow layoutIfNeeded];
  MVOutlineRow *far = [outline itemAtRow:outline.numberOfRows - 40];
  [tree selectKey:far.key];
  [tree.contentView scrollToPoint:NSMakePoint(0, NSMinY([outline rectOfRow:outline.numberOfRows - 60]))];
  [tree reflectScrolledClipView:tree.contentView];
  NSPoint was = tree.contentView.bounds.origin;
  NSMutableArray *keys = [NSMutableArray array];
  tree.rows = MVViewsRows(MVViewsMany(3000), @[], keys);
  [window.nsWindow layoutIfNeeded];
  NSPoint now = tree.contentView.bounds.origin;
  MVCheck(@"views: rows told again keep the row chosen and where the outline was scrolled", [tree.selected.key isEqual:far.key] && fabs(now.y - was.y) < 1, [NSString stringWithFormat:@"chosen %@ of %@, at %.0f of %.0f", tree.selected.key, far.key, now.y, was.y]);
  [tree selectKey:nil];
}

/// A row's words are the app's, as read: its lines cut at their end where the row is short, and the row chosen, the card
/// under the outline holds them whole.
static void checkWhole(MVWindow *window, MVViewsPane *pane) {
  NSOutlineView *outline = ((MVOutline *)[pane valueForKey:@"_tree"]).outlineView;
  [window.nsWindow layoutIfNeeded];
  MVOutlineCell *cell = [outline viewAtColumn:0 row:3 makeIfNecessary:YES];
  MVOutlineRow *row = [outline itemAtRow:3];
  BOOL marked = cell.content && ((MVOutlineLine *)cell.textField).content && ((MVOutlineLine *)cell.detail).content && cell.textField.lineBreakMode == NSLineBreakByTruncatingTail && cell.detail.lineBreakMode == NSLineBreakByTruncatingTail;
  [outline selectRowIndexes:[NSIndexSet indexSetWithIndex:3] byExtendingSelection:NO];
  MVPump(0.05);
  BOOL whole = row.detail.length && [pane.detail containsString:row.detail] && [pane.detail containsString:row.help];
  MVCheck(@"views: a row's words are the app's as read, its lines cut at their end, and the row chosen, the card under the outline holds them whole", marked && whole, [NSString stringWithFormat:@"marked %d; %@ / %@", marked, row.detail, pane.detail]);
  [pane choose:-1];
}

void MVCheckViewsTree(MVWindow *window) {
  MVViewsPane *pane = window.inspector.views;
  checkMany(window, pane);
  checkToldAgain(window, pane);
  checkWhole(window, pane);
  checkParts(window, pane);
}
