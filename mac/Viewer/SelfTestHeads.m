// The one head the Accessibility, Views, Data, Logs and Performance panes wear, by itself: a line of where each stands,
// first in its column; Refresh at that line's end where reading again means something, and none where it does not; View's Refresh Pane, ⌘R, pressing it, held where there is none; a refusal said whole, in the band under the
// line or in the middle of a pane with nothing read; and the primary action at the pane's foot. What each pane says is checked with its own pane.
#import "AuditPane.h"
#import "DataPane.h"
#import "EmptyState.h"
#import "PaneFrame.h"
#import "PaneHead.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "ViewsPane.h"
#import "Window.h"
#import "WindowParts.h"
#import "Words.h"

/// The five, by the index `showPane:` takes: the name Refresh is found by and the control it sends, or none; the action
/// that stands at the pane's foot, and whether it stands trailing there; and the empty state that says a refusal with
/// nothing read yet, or none where the band under the line says it.
static const struct {
  NSInteger pane;
  const char *name, *refresh, *primary;
  BOOL trailing;
  const char *none;
  /// Its line says nothing before the pane has read something, and stands out of sight: only the tab's own word is left.
  BOOL silent;
} kHeads[] = {
    {MVPaneAccessibility, "Accessibility", "auditAgain", "auditExport", YES, "auditNone", NO},
    {MVPaneViews, "Views", NULL, NULL, NO, "viewsNone", YES},
    {MVPaneData, "Data", "dataRead", "dataPull", YES, "dataNone", YES},
    {MVPaneLogs, "Logs", NULL, NULL, NO, NULL, YES},
    {MVPanePerf, "Performance", NULL, "dashboard", NO, NULL, NO},
};
static const size_t kHeadCount = sizeof kHeads / sizeof kHeads[0];

/// Words that wrap at the Inspector's width, of no table: a refusal said whole is said in each of them.
static NSString *const kRefused = @"The device said no to this, as it does where the app in front is none of yours: open one of your apps on it, then try once more";

/// The pane shown, standing in its window and laid out, as a click on its tab leaves it.
static NSView *shown(MVWindow *window, size_t i) {
  [window showPane:kHeads[i].pane];
  MVPump(0.1);
  [window.nsWindow layoutIfNeeded];
  return [window.inspector madePane:kHeads[i].pane];
}

static MVPaneHead *headOf(MVWindow *window, NSInteger pane) {
  NSView *view = [window.inspector madePane:pane];
  return [view conformsToProtocol:@protocol(MVHeaded)] ? ((id<MVHeaded>)view).head : nil;
}

static NSString *nameOf(size_t i) {
  return [NSString stringWithFormat:@"head: %s", kHeads[i].name];
}

/// The column the pane stands in, or none for one not yet in it.
static MVPaneFrame *columnOf(NSView *pane) {
  return [pane respondsToSelector:@selector(column)] ? ((id<MVHeaded>)pane).column : nil;
}

/// Its first line as far under the head's top in every pane: 5 points, where Refresh's symbol beside it has its middle.
static void checkLineHigh(MVPaneHead *head, size_t i, BOOL framed) {
  NSView *line = head.line;
  NSRect at = [line convertRect:line.bounds toView:nil], in = [head convertRect:head.bounds toView:nil];
  if (framed) return MVCheck([nameOf(i) stringByAppendingString:@": its line stands in the middle of the head's one row"], fabs(NSMidY(in) - NSMidY(at)) < 1, [NSString stringWithFormat:@"%@ in %@", NSStringFromRect(at), NSStringFromRect(in)]);
  MVCheck([nameOf(i) stringByAppendingString:@": its first line stands as high as in the other panes"], fabs(NSMaxY(in) - NSMaxY(at) - 5) < 1, [NSString stringWithFormat:@"%.1f under the head's top", NSMaxY(in) - NSMaxY(at)]);
}

/// Its line first in its column, in sight and saying something, or in none with nothing to say yet; its Refresh at that line's end, named for a screen reader,
/// or no Refresh at all.
static void checkHead(MVWindow *window, size_t i) {
  NSView *pane = shown(window, i);
  MVPaneHead *head = headOf(window, kHeads[i].pane);
  MVPaneFrame *framed = columnOf(pane);
  NSStackView *column = (NSStackView *)head.superview;
  BOOL first = framed ? framed.head == head : [column isKindOfClass:NSStackView.class] && column.arrangedSubviews.firstObject == head;
  first = first && [head isDescendantOf:pane];
  BOOL says = !head.line.isHiddenOrHasHiddenAncestor && head.said.length > 0, empty = (framed || head.line.hidden) && !head.said.length;
  BOOL line = [head.line isDescendantOf:head] && (kHeads[i].silent ? empty : says);
  MVCheck([nameOf(i) stringByAppendingString:@": the pane wears the head, its line first in its column and saying where it stands"], head && first && line, head.said);
  if (!kHeads[i].silent) checkLineHigh(head, i, framed != nil);
  NSButton *refresh = head.refresh;
  if (!kHeads[i].refresh) {
    MVCheck([nameOf(i) stringByAppendingString:@": it has no Refresh"], !refresh, refresh.description);
    return;
  }
  NSRect at = [refresh convertRect:refresh.bounds toView:nil], by = [head.line convertRect:head.line.bounds toView:nil], in = [head convertRect:head.bounds toView:nil];
  BOOL placed = [refresh isDescendantOf:head] && NSMaxX(by) <= NSMinX(at) && fabs(NSMaxX(at) - NSMaxX(in)) < 1 && fabs(NSMaxY(at) - NSMaxY(in)) < 1;
  BOOL named = [refresh.identifier isEqual:@(kHeads[i].refresh)] && [refresh.accessibilityLabel isEqual:MVWord(@"Refresh")] && [refresh.toolTip isEqual:MVWord(@"Refresh")];
  MVCheck([nameOf(i) stringByAppendingString:@": its Refresh stands at the end of the head's first line, named for a screen reader"], placed && named && head.canRefresh, [NSString stringWithFormat:@"%@ beside %@ in %@", NSStringFromRect(at), NSStringFromRect(by), NSStringFromRect(in)]);
}

/// View's Refresh Pane, by ⌘R: held where the pane shown has no Refresh, and where it has, it sends what Refresh sends.
static void checkKey(MVWindow *window, NSMenuItem *item, size_t i) {
  shown(window, i);
  id<NSUserInterfaceValidations> validates = (id<NSUserInterfaceValidations>)window;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"control"]) [sent addObject:message];
  });
  BOOL on = [validates validateUserInterfaceItem:item];
  [window control:item];
  MVPump(0.1);
  MVTapEmits(nil);
  if (!kHeads[i].refresh) return MVCheck([nameOf(i) stringByAppendingString:@": ⌘R is held, and asks nothing"], !on && !sent.count, sent.description);
  BOOL reached = sent.count == 1 && [sent[0][@"name"] isEqual:@(kHeads[i].refresh)];
  MVCheck([nameOf(i) stringByAppendingString:@": ⌘R presses its Refresh, once"], on && reached, sent.description);
}

static void checkKeys(MVWindow *window) {
  NSMenu *view = [MVMainMenu(nil) itemWithTitle:MVWord(@"View")].submenu;
  NSInteger at = [view indexOfItemWithRepresentedObject:@"refresh"];
  NSMenuItem *item = at >= 0 ? [view itemAtIndex:at] : nil;
  MVCheck(@"head: View has Refresh Pane, in title case, on ⌘R", [item.title isEqual:MVWord(@"Refresh Pane")] && [item.keyEquivalent isEqual:@"r"] && item.keyEquivalentModifierMask == NSEventModifierFlagCommand && item.action == @selector(control:), item.title);
  if (!item) return;
  for (size_t i = 0; i < kHeadCount; i++) checkKey(window, item, i);
  id<NSUserInterfaceValidations> validates = (id<NSUserInterfaceValidations>)window;
  // a check under way holds Refresh, and ⌘R with it
  [window showPane:MVPaneAccessibility];
  [window.inspector.audit show:@{@"op": @"audit", @"state": @"reading"}];
  BOOL reading = [validates validateUserInterfaceItem:item];
  [window.inspector.audit show:@{@"op": @"audit", @"state": @"waiting"}];
  BOOL waiting = [validates validateUserInterfaceItem:item];
  [window openInspector:NO];
  BOOL closed = [validates validateUserInterfaceItem:item];
  [window openInspector:YES];
  MVPump(0.2);
  MVCheck(@"head: ⌘R is held while the pane's Refresh is, and while no Inspector shows", !reading && waiting && !closed, [NSString stringWithFormat:@"reading %d, waiting %d, closed %d", reading, waiting, closed]);
}

/// The words each pane's refusal says in its band, made to say them as the parent or a person would.
static NSString *refuse(MVInspector *inspector, NSInteger pane) {
  if (pane == MVPaneAccessibility) [inspector.audit show:@{@"op": @"audit", @"state": @"failed", @"why": kRefused}];
  if (pane == MVPaneViews) [inspector.views show:@{@"op": @"answer",
                                                   @"name": @"views",
                                                   @"ok": @NO,
                                                   @"text": kRefused,
                                                   @"views": @[]}];
  if (pane == MVPaneData) [inspector.data show:@{@"op": @"answer",
                                                 @"name": @"data",
                                                 @"ok": @NO,
                                                 @"text": kRefused}];
  if (pane == MVPaneLogs) [inspector.logs show:@{@"op": @"logs",
                                                 @"lines": @[],
                                                 @"note": kRefused}];
  if (pane == MVPanePerf) [inspector.perf showMeasured:@{@"title": @"No measure", @"detail": @"", @"hint": kRefused}];
  return kRefused;
}

/// What each pane looks like refused: its line kept, and the refusal whole, once: in the band under the line, or with
/// nothing read yet in the middle of the pane, where what it says to do is the only thing there.
static void checkRefused(MVWindow *window, size_t i) {
  shown(window, i);
  NSString *words = refuse(window.inspector, kHeads[i].pane);
  [window.nsWindow layoutIfNeeded];
  NSView *pane = [window.inspector madePane:kHeads[i].pane];
  MVPaneHead *head = headOf(window, kHeads[i].pane);
  if (kHeads[i].none) {
    MVEmptyState *none = (MVEmptyState *)MVFindNamed(pane, @(kHeads[i].none));
    NSMutableArray<NSString *> *lost = [NSMutableArray array];
    MVWordsCut(none, pane, lost);
    BOOL said = !none.isHiddenOrHasHiddenAncestor && !none.waits && [none.words.stringValue isEqual:words] && none.title.stringValue.length && !lost.count;
    return MVCheck([nameOf(i) stringByAppendingString:@": with nothing read a refusal is said whole in the pane's middle, and not twice"], said && !head.band.said.length && ![head.said isEqual:words], lost.count ? [lost componentsJoinedByString:@"; "] : none.words.stringValue);
  }
  MVAnswerView *band = head.band;
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  MVWordsCut(band, pane, cut);
  NSRect line = [head.line convertRect:head.line.bounds toView:nil], under = [band convertRect:band.bounds toView:nil];
  // a pane whose line says nothing yet has the band in its place
  NSRect in = [head convertRect:head.bounds toView:nil];
  BOOL placed = band.superview == (columnOf(pane).shows ?: head) && !band.isHiddenOrHasHiddenAncestor && (head.line.hidden ? kHeads[i].silent && fabs(NSMaxY(under) - NSMaxY(in)) < 1 : NSMaxY(under) <= NSMinY(line) + 0.5);
  BOOL whole = [band.said isEqual:words] && !cut.count && ![head.said isEqual:words] && band.tone != MVAnswerDone;
  MVCheck([nameOf(i) stringByAppendingString:@": a refusal is said whole in the band under its line, the line kept"], placed && whole, cut.count ? [cut componentsJoinedByString:@"; "] : band.said);
}

/// The controls a person sees in `view`, `primary` left out.
static void controlsIn(NSView *view, NSView *primary, NSMutableArray<NSView *> *found) {
  if (view.isHiddenOrHasHiddenAncestor || view == primary) return;
  BOOL field = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable;
  if (field || [view isKindOfClass:NSButton.class] || [view isKindOfClass:NSSlider.class]) [found addObject:view];
  for (NSView *inside in view.subviews) controlsIn(inside, primary, found);
}

/// Its primary action at its foot, under every other control in sight, and trailing where it stands in a row.
static void checkPrimary(MVWindow *window, size_t i) {
  if (!kHeads[i].primary) return;
  NSView *pane = shown(window, i);
  // Performance offers its page once there is a result to show on it
  if (kHeads[i].pane == MVPanePerf) {
    [window.inspector.perf showMeasured:@{@"ok": @YES,
                                          @"title": @"Cold launch",
                                          @"value": @"412 ms",
                                          @"detail": @"median of 6"}];
    [window.nsWindow layoutIfNeeded];
  }
  // Data offers its own with files to save
  if (kHeads[i].pane == MVPaneData) {
    [window.inspector.data show:@{@"op": @"answer",
                                  @"name": @"data",
                                  @"part": @"files",
                                  @"app": @"dev.app",
                                  @"entries": @[@{@"path": @"notes.json",
                                                  @"size": @"12 B"}]}];
    [window.nsWindow layoutIfNeeded];
  }
  NSView *primary = MVFindControl(pane, @(kHeads[i].primary));
  NSRect at = [primary convertRect:primary.bounds toView:nil];
  NSMutableArray<NSView *> *others = [NSMutableArray array];
  controlsIn(pane, primary, others);
  NSMutableArray<NSString *> *lower = [NSMutableArray array];
  for (NSView *other in others)
    if (NSMinY([other convertRect:other.bounds toView:nil]) < NSMinY(at) - 0.5) [lower addObject:other.identifier ?: NSStringFromClass(other.class)];
  NSRect inPane = [primary convertRect:primary.bounds toView:pane];
  BOOL trailing = !kHeads[i].trailing || NSMaxX(inPane) >= NSWidth(pane.bounds) - 1;
  MVCheck([nameOf(i) stringByAppendingString:@": its primary action stands at its foot, trailing"], primary && !primary.isHiddenOrHasHiddenAncestor && !lower.count && trailing, lower.count ? [lower componentsJoinedByString:@", "] : NSStringFromRect(inPane));
}

void MVCheckPaneHeads(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"heads",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  [window showPane:MVPanePerf];
  MVPump(0.3);
  for (size_t i = 0; i < kHeadCount; i++) checkHead(window, i);
  for (size_t i = 0; i < kHeadCount; i++) checkRefused(window, i);
  for (size_t i = 0; i < kHeadCount; i++) checkPrimary(window, i);
  checkKeys(window);
}
