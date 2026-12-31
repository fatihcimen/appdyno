// The Views pane's outline as a person uses it on a big app: 3,000 views read and shown, all open, within a hitch; a row
// a person closed stays closed as the screen is read again, and rows told again keep the row chosen and the scroll; a
// search shows what holds its words under the views they stand in; ⌘F into it; Face Front; the hint under the picture;
// and the split dragged, the picture keeping its least.
#import "OutlineView.h"
#import "SelfTest.h"
#import "ViewsPane.h"
#import "WindowParts.h"
#import "Words.h"
#import <objc/runtime.h>
#import <stdatomic.h>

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

static BOOL making(MVViewsPane *pane) {
  return [[pane valueForKey:@"_making"] boolValue];
}

/// The longest `act` held the main thread, each pass until the read it gave shows counted, as it is made off the main
/// thread: at the most five seconds. In `landed`, how long it took to show; in `aside`, whether it was made off it.
static double held(MVViewsPane *pane, void (^act)(void), double *landed, BOOL *aside) {
  double start = MVNowMs();
  void (^asked)(void) = ^{
    act();
    *aside = making(pane);
  };
  double most = MVLongestHold(0.01, asked, nil);
  for (int i = 0; i < 500 && making(pane); i++) most = MAX(most, MVLongestHold(0.01, ^{}, nil));
  *landed = MVNowMs() - start;
  return most;
}

NSDictionary<NSString *, NSNumber *> *MVViewsTimes(MVWindow *window) {
  MVViewsPane *pane = window.inspector.views;
  NSArray *many = MVViewsMany(3000);
  MVOutline *tree = [pane valueForKey:@"_tree"];
  double landed = 0, landedAgain = 0;
  BOOL aside = NO, asideAgain = NO;
  double shown = held(pane, ^{ [pane show:viewsRead(many)]; }, &landed, &aside);
  NSUInteger open = tree.shown, planes = pane.scene.planes;
  // a card closed, as a person closes one: read again, the same screen keeps it closed and the rest open
  MVOutlineRow *card = pane.rows[2];
  [tree.outlineView collapseItem:card];
  double again = held(pane, ^{ [pane show:viewsRead(many)]; }, &landedAgain, &asideAgain);
  NSUInteger closed = tree.shown;
  BOOL kept = ![tree.expanded containsObject:card.key] && [pane.rows[2].key isEqual:card.key];
  double found = MVShownMs(window.nsWindow, ^{
    search(pane, @"UIButton");
  });
  NSUInteger matched = tree.shown;
  search(pane, @"");
  return @{@"shown": @(shown),
           @"again": @(again),
           @"found": @(found),
           @"landed": @(MAX(landed, landedAgain)),
           @"aside": @(aside && asideAgain),
           @"drawn": @(MVViewsShown(many).count),
           @"open": @(open),
           @"planes": @(planes),
           @"closed": @(closed),
           @"kept": @(kept),
           @"matched": @(matched)};
}

/// 3,000 views read: made off the main thread, the pane, its picture's planes and its outline, all open, shown with no
/// pass past a hitch; read again, a row a person closed stays closed; a search for a card's words shows them under their
/// cards.
static void checkMany(MVWindow *window) {
  NSDictionary<NSString *, NSNumber *> *took = MVViewsTimes(window);
  NSUInteger drawn = took[@"drawn"].unsignedIntegerValue, open = took[@"open"].unsignedIntegerValue, closed = took[@"closed"].unsignedIntegerValue, matched = took[@"matched"].unsignedIntegerValue;
  MVCheck(@"views: 3,000 views read, made off the main thread, stand each as a row, all open, under the view each is in, and each as a plane", took[@"aside"].boolValue && open == drawn && drawn >= 2990 && took[@"planes"].unsignedIntegerValue == drawn, [NSString stringWithFormat:@"made aside %d; %lu rows and %lu planes for %lu drawn, shown in %.0f ms", took[@"aside"].boolValue, (unsigned long)open, (unsigned long)took[@"planes"].unsignedIntegerValue, (unsigned long)drawn, took[@"landed"].doubleValue]);
  MVCheck(@"views: a view a person closed stays closed as the screen is read again, the rest open", closed == drawn - 4 && took[@"kept"].boolValue, [NSString stringWithFormat:@"%lu rows", (unsigned long)closed]);
  NSUInteger cards = (drawn - 2) / 5;
  MVCheck(@"views: a search shows each view of its words under the views it stands in", matched == 2 + cards * 2, [NSString stringWithFormat:@"%lu rows for %lu cards", (unsigned long)matched, (unsigned long)cards]);
  double shown = took[@"shown"].doubleValue, again = took[@"again"].doubleValue, found = took[@"found"].doubleValue;
  MVJudgeTime(@"speed: 3,000 views read, read again and searched in the Views pane, each holding the main thread within a hitch", shown < 100 && again < 100 && found < 100, [NSString stringWithFormat:@"read %.1f ms, again %.1f ms, at the most a pass, shown in %.0f ms; searched %.1f ms", shown, again, took[@"landed"].doubleValue, found]);
}

/// A read past a few hundred views is made off the main thread, what was shown standing until it shows; one of a few
/// after it shows at once, and stays: the big one before it, made after it, is never shown over it.
static void checkNewest(MVViewsPane *pane) {
  MVOutline *tree = [pane valueForKey:@"_tree"];
  NSArray *few = MVViewsMany(42), *more = MVViewsMany(67);
  [pane show:viewsRead(few)];
  NSUInteger before = tree.shown;
  [pane show:viewsRead(MVViewsMany(3000))];
  BOOL waits = making(pane) && tree.shown == before;
  [pane show:viewsRead(more)];
  BOOL atOnce = !making(pane) && tree.shown == MVViewsShown(more).count;
  MVPump(1);
  BOOL stays = tree.shown == MVViewsShown(more).count && pane.scene.planes == MVViewsShown(more).count;
  MVCheck(@"views: a big read stands behind what was shown while it is made, and a read after it shows at once and stays", waits && atOnce && stays, [NSString stringWithFormat:@"waits %d, at once %d, %lu rows and %lu planes for %lu", waits, atOnce, (unsigned long)tree.shown, (unsigned long)pane.scene.planes, (unsigned long)MVViewsShown(more).count]);
}

/// Tied to a plane, it counts as it goes with it whether the plane went on the main thread or another.
@interface MVPlaneGone : NSObject
@end

static atomic_uint planesGoneHere, planesGoneAside;

@implementation MVPlaneGone
- (void)dealloc {
  atomic_fetch_add(NSThread.isMainThread ? &planesGoneHere : &planesGoneAside, 1);
}
@end

/// Three reads shown in one pass, each made beforehand and held by nothing but the scene once shown, as the pane's are:
/// at once only the last read's planes are in the scene and found by a click, and the two before go off the main thread.
static void checkThrice(MVViewsPane *pane) {
  MVViewsScene *scene = pane.scene;
  SCNNode *stack = [scene valueForKey:@"_stack"];
  atomic_store(&planesGoneHere, 0);
  atomic_store(&planesGoneAside, 0);
  NSMutableArray<MVViewsMade *> *reads = [NSMutableArray array];
  for (NSNumber *count in @[@3000, @3000, @42]) @autoreleasepool {
      MVViewsMade *made = [scene planesOf:MVViewsMany(count.unsignedIntegerValue) picture:nil];
      [made make];
      static char tie;
      if (count.integerValue > 42) objc_setAssociatedObject([[made valueForKey:@"_node"] childNodes].firstObject, &tie, [MVPlaneGone new], OBJC_ASSOCIATION_RETAIN_NONATOMIC);
      [reads addObject:made];
    }
  NSUInteger last = reads.lastObject.views.count, shown = MVViewsShown(reads.lastObject.views).count;
  while (reads.count) @autoreleasepool {
      MVViewsMade *made = reads.firstObject;
      [reads removeObjectAtIndex:0];
      [scene showMade:made];
    }
  SCNNode *all = [scene valueForKey:@"_all"];
  NSArray<SCNNode *> *edges = @[[scene valueForKey:@"_edges"], [scene valueForKey:@"_chosenEdges"]];
  NSUInteger others = 0;
  for (SCNNode *node in stack.childNodes) others += node != all && ![edges containsObject:node];
  NSArray<NSNumber *> *found = [scene viewsAt:NSMakePoint(NSMidX(scene.bounds), NSMidY(scene.bounds))];
  BOOL ownOnly = found.count > 0 && [found indexesOfObjectsPassingTest:^BOOL(NSNumber *at, __unused NSUInteger i, __unused BOOL *stop) { return at.unsignedIntegerValue >= last; }].count == 0;
  BOOL settled = MVPumpUntil(3, ^BOOL { return atomic_load(&planesGoneHere) + atomic_load(&planesGoneAside) == 2; });
  unsigned here = atomic_load(&planesGoneHere), aside = atomic_load(&planesGoneAside);
  MVCheck(@"views: three reads shown in one pass: at once only the last read's planes are in the scene and found by a click, and the two before go off the main thread", others == 0 && ownOnly && settled && here == 0 && all.childNodes.count == shown && scene.planes == shown, [NSString stringWithFormat:@"%lu other trees in the scene; clicked %@ of %lu views; of the two before, %u gone on the main thread and %u off it; %lu planes", (unsigned long)others, found, (unsigned long)last, here, aside, (unsigned long)scene.planes]);
  [pane show:viewsRead(MVViewsMany(42))];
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
  BOOL whole = row.detail.length && [pane.detail hasPrefix:row.help] && [pane.detail containsString:[MVWord(@"Place") stringByAppendingString:@"\t"]] && [pane.detail containsString:[MVWord(@"Size") stringByAppendingString:@"\t"]];
  MVCheck(@"views: a row's words are the app's as read, its lines cut at their end, and the row chosen, the card under the outline holds them whole", marked && whole, [NSString stringWithFormat:@"marked %d; %@ / %@", marked, row.detail, pane.detail]);
  [pane choose:-1];
}

/// The room under a view, as it stands in its stack.
static CGFloat under(NSView *view) {
  NSView *in = view.superview;
  return in.isFlipped ? NSHeight(in.bounds) - NSMaxY(view.frame) : NSMinY(view.frame);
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
  // the two apart by room and no rule: a black line ran through the pane in dark, the filter a point under it
  NSArray<NSView *> *sides = split.arrangedSubviews;
  CGFloat apart = NSMinY(sides[1].frame) - NSMaxY(sides[0].frame);
  NSBitmapImageRep *drawn = [split bitmapImageRepForCachingDisplayInRect:split.bounds];
  [NSGraphicsContext saveGraphicsState];
  NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:drawn];
  [split drawDividerInRect:NSMakeRect(0, 0, NSWidth(split.bounds), split.dividerThickness)];
  [NSGraphicsContext restoreGraphicsState];
  CGFloat ruled = 0;
  for (NSInteger y = 0; y < drawn.pixelsHigh; y++) ruled = MAX(ruled, [drawn colorAtX:20 y:y].alphaComponent);
  MVCheck(@"views: room and no rule parts the picture from the outline under it", apart >= 8 && ruled == 0, [NSString stringWithFormat:@"%.0f apart, a rule of %.2f", apart, ruled]);
  // the split fills what the pane leaves it, the card under it at the pane's foot, and the outline its side
  CGFloat below = under(((NSStackView *)split.superview).arrangedSubviews.lastObject), belowTree = under(tree);
  BOOL fills = below < 1 && belowTree < 1;
  CGFloat scene = NSHeight(pane.scene.frame);
  // the divider dragged by a mouse's own events, as a person drags it, all the way each way: up, the outline takes the
  // picture's room down to its least; down, the picture takes it back down to the outline's least
  MVDragDivider(split, 0, -NSHeight(split.bounds));
  [window.nsWindow layoutIfNeeded];
  CGFloat upTree = NSHeight(tree.frame), upScene = NSHeight(pane.scene.frame);
  MVDragDivider(split, 0, NSHeight(split.bounds));
  [window.nsWindow layoutIfNeeded];
  CGFloat downTree = NSHeight(tree.frame), downScene = NSHeight(pane.scene.frame);
  NSString *said = [NSString stringWithFormat:@"%.0f under the card, %.0f under the outline, ambiguous %d; picture first %.0f; up: outline %.0f, picture %.0f; down: outline %.0f, picture %.0f", below, belowTree, split.hasAmbiguousLayout, scene, upTree, upScene, downTree, downScene];
  MVCheck(@"views: the split fills the pane, its picture first at its own height, above its least", fills && !split.hasAmbiguousLayout && scene > 120 + 1, said);
  MVCheck(@"views: the divider dragged up gives the outline the picture's room down to its least, and down gives it back down to the outline's", fabs(upScene - 120) < 1 && upTree > downTree && fabs(downTree - 160) < 1 && downScene > upScene, said);
  // the window made 100 points taller, its top where it stood: the outline takes what the pane gains, the picture keeps
  // its height
  NSWindow *ns = window.nsWindow;
  NSRect was = ns.frame;
  CGFloat treeWas = NSHeight(tree.frame), sceneWas = NSHeight(pane.scene.frame);
  [ns setFrame:NSMakeRect(NSMinX(was), NSMinY(was) - 100, NSWidth(was), NSHeight(was) + 100) display:NO];
  [ns layoutIfNeeded];
  CGFloat treeGained = NSHeight(tree.frame) - treeWas, sceneGained = NSHeight(pane.scene.frame) - sceneWas;
  [ns setFrame:was display:NO];
  [ns layoutIfNeeded];
  MVCheck(@"views: a taller pane gives the outline what it gains, and the picture keeps its height", treeGained > 90 && fabs(sceneGained) < 1, [NSString stringWithFormat:@"outline %+.0f, picture %+.0f", treeGained, sceneGained]);
}

/// The window as short as it goes, its Inspector open: the pane gives way to it down to the picture's least and a row of
/// the outline, which hold the window, no part of the pane over another nor past its foot, and no word cut. Its heights
/// are said whatever comes: with the two let go of for the window's own size, both stood at nothing.
static void checkShort(MVWindow *window, MVViewsPane *pane) {
  NSWindow *ns = window.nsWindow;
  NSRect was = ns.frame;
  [ns setContentSize:NSMakeSize(NSWidth(ns.contentView.frame), 200)];
  MVPump(0.05);
  [ns layoutIfNeeded];
  MVOutline *tree = [pane valueForKey:@"_tree"];
  NSSplitView *split = [pane valueForKey:@"_split"];
  NSMutableArray<NSValue *> *parts = [NSMutableArray array];
  for (NSView *part in ((NSStackView *)split.superview).arrangedSubviews)
    if (!part.hidden) [parts addObject:[NSValue valueWithRect:[pane convertRect:part.bounds fromView:part]]];
  BOOL apart = YES;
  for (NSUInteger i = 0; i < parts.count; i++)
    for (NSUInteger j = i + 1; j < parts.count; j++) apart = apart && NSHeight(NSIntersectionRect(parts[i].rectValue, parts[j].rectValue)) < 0.5;
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  MVWordsCut(pane, pane, cut);
  CGFloat picture = NSHeight(pane.scene.frame), outline = NSHeight(tree.frame), row = tree.rowHeight, foot = under(((NSStackView *)split.superview).arrangedSubviews.lastObject);
  NSString *said = [NSString stringWithFormat:@"window %.0f tall, Inspector open %d: picture %.0f, outline %.0f for a row of %.0f; apart %d, %.0f under its foot; cut %@", NSHeight(ns.contentView.frame), !pane.isHiddenOrHasHiddenAncestor, picture, outline, row, apart, foot, [cut componentsJoinedByString:@" | "]];
  [ns setFrame:was display:NO];
  [ns layoutIfNeeded];
  MVCheck(@"views: the window as short as it goes, the pane gives way to it down to the picture's least and a row of its outline, nothing over another or cut", !pane.isHiddenOrHasHiddenAncestor && picture >= 120 - 0.5 && outline >= row && apart && foot > -0.5 && !cut.count, said);
}

void MVCheckViewsTree(MVWindow *window) {
  MVViewsPane *pane = window.inspector.views;
  checkNewest(pane);
  checkMany(window);
  checkToldAgain(window, pane);
  checkWhole(window, pane);
  checkParts(window, pane);
  checkShort(window, pane);
  // last: the 42 views it leaves would give the checks before it too few rows
  checkThrice(pane);
}
