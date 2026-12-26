// The Network window's hosts folded: a host's row of its own height right over its requests, which a press on it puts
// away and back, by the pointer, by a screen reader and from the menu bar; and what a person looks for or opens, which
// no fold hides.
#import "NetworkColumns.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

/// The rows as they stand: `a.test 3 open`, and a request's number.
static NSString *stands(MVNetworkTable *list) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  [list.shown enumerateObjectsUsingBlock:^(MVRow *row, NSUInteger at, __unused BOOL *stop) {
    MVNetworkGroupCell *cell = row.header ? [list.tableView viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES] : nil;
    NSString *how = [cell.accessibilityValue isEqual:MVWord(@"open")] ? @"open" : [cell.accessibilityValue isEqual:MVWord(@"closed")] ? @"closed"
                                                                                                                                      : @"unsaid";
    [said addObject:row.header ? [NSString stringWithFormat:@"%@ %lu %@", row.title, (unsigned long)row.count, how] : [@"#" stringByAppendingString:row.key]];
  }];
  return [said componentsJoinedByString:@" "];
}

/// A press of the pointer on the row at a place, as the window gives it to the table.
static void pressRow(MVNetworkTable *list, NSInteger at, NSEventModifierFlags keys) {
  NSTableView *table = list.tableView;
  [table scrollRowToVisible:at];
  NSRect row = [table rectOfRow:at];
  NSPoint point = [table convertPoint:NSMakePoint(NSMidX(row), NSMidY(row)) toView:nil];
  NSEvent * (^event)(NSEventType) = ^(NSEventType type) {
    return [NSEvent mouseEventWithType:type location:point modifierFlags:keys timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:table.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  };
  // a table takes a press in a window that is key, which a test's, kept behind, poses as
  id<MVKeptBehind> kept = (id<MVKeptBehind>)table.window;
  kept.poses = YES;
  [NSApp postEvent:event(NSEventTypeLeftMouseUp) atStart:YES];
  [table mouseDown:event(NSEventTypeLeftMouseDown)];
  kept.poses = NO;
}

static NSDictionary *asked(NSInteger last) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSInteger i = 1; i <= last; i++) [all addObject:MVNetworkRequest(i, @"GET", [NSString stringWithFormat:@"https://%@/v1/items/%ld", i == 2 ? @"b.test" : @"a.test", (long)i], 200, 12)];
  return MVNetworkProbing(all);
}

/// 26 pt each, right under the request before it, its name and its counts whole in it, as wide as the list.
void MVCheckNetworkGroupsHigh(MVNetworkTable *list, NSString *when) {
  NSTableView *table = list.tableView;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL right = YES;
  CGFloat ends = 0;
  for (NSInteger at = 0; at < table.numberOfRows; at++) {
    NSRect row = [table rectOfRow:at];
    BOOL heads = list.shown[(NSUInteger)at].header;
    NSView *cell = heads ? [table viewAtColumn:0 row:at makeIfNecessary:YES] : nil;
    NSRect in = cell ? [cell convertRect:cell.bounds toView:table] : row;
    [said addObject:[NSString stringWithFormat:@"%.0f+%.0f cell %.0f+%.0f x %.0f", NSMinY(row), NSHeight(row), NSMinY(in), NSHeight(in), NSWidth(in)]];
    right &= fabs(NSMinY(row) - ends) < 0.5 && NSHeight(row) == (heads ? 26 : 22) && fabs(NSMidY(in) - NSMidY(row)) <= 1 && (!heads || NSWidth(in) > NSWidth(table.visibleRect) - 40);
    ends = NSMaxY(row);
  }
  MVCheck([NSString stringWithFormat:@"folds: a group's row is 26 pt high, right under the row before it and as wide as the list, %@", when], right, [said componentsJoinedByString:@", "]);
}

void MVCheckNetworkFolds(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:asked(4)];
  [pane choose:@"networkByHost"];
  MVPump(0.05);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  MVCheckNetworkGroupsHigh(list, @"as the list is first grouped");
  NSString *open = stands(list);
  pressRow(list, 0, 0);
  NSString *closed = stands(list);
  NSUInteger listed = pane.rows.count;
  // read again as the capture runs, and with more of it
  [pane show:asked(5)];
  NSString *again = stands(list);
  pressRow(list, 0, 0);
  NSString *back = stands(list);
  MVCheck(@"folds: a press on a host's row puts its requests away, kept as more come, and another puts them back", [open isEqual:@"a.test 3 open #1 #3 #4 b.test 1 open #2"] && [closed isEqual:@"a.test 3 closed b.test 1 open #2"] && listed == 4 && [again isEqual:@"a.test 4 closed b.test 1 open #2"] && [back isEqual:@"a.test 4 open #1 #3 #4 #5 b.test 1 open #2"], [@[open, closed, again, back] componentsJoinedByString:@" | "]);
  MVNetworkGroupCell *head = [list.tableView viewAtColumn:0 row:0 makeIfNecessary:YES];
  BOOL pressed = [head accessibilityPerformPress];
  MVCheck(@"folds: a screen reader has a host's row as a button that says whether it is open, and its press turns it", [head.accessibilityRole isEqual:NSAccessibilityButtonRole] && head.accessibilityLabel.length && pressed && [stands(list) hasPrefix:@"a.test 4 closed b.test"], stands(list));
  // one opened from elsewhere, as an agent opens it, or by the arrow of a rule: its host opens with it
  [pane chooseRequest:@"3"];
  MVCheck(@"folds: a request opened from outside the list opens its host", [list.selected.key isEqual:@"3"] && [stands(list) hasPrefix:@"a.test 4 open"], stands(list));
  pressRow(list, 0, 0);
  MVPump(0.05);
  NSView *card = [pane valueForKey:@"_detailView"];
  MVCheck(@"folds: put away with its host, the request chosen is chosen no more, and its card closes", !list.selected && card.isHiddenOrHasHiddenAncestor && [stands(list) hasPrefix:@"a.test 4 closed"], [NSString stringWithFormat:@"%@, card %d", stands(list), !card.isHiddenOrHasHiddenAncestor]);
  pane.filter.words = @"items/4";
  NSString *found = stands(list);
  pane.filter.words = @"";
  MVCheck(@"folds: what a person looks for stands in sight under its host, closed or not, which is closed again after", [found isEqual:@"a.test 1 open #4"] && [stands(list) hasPrefix:@"a.test 4 closed"], [@[found, stands(list)] componentsJoinedByString:@" | "]);
  NSMenu *bar = MVMainMenu(nil);
  MVNetworkMenuJoin(bar, pane);
  NSMenuItem *all = [[NSMenuItem alloc] init];
  NSMenu *groups = [[bar itemWithTitle:MVWord(@"Network")].submenu itemWithTitle:MVWord(@"Group By")].submenu;
  for (NSMenuItem *item in groups.itemArray)
    if ([item.identifier isEqual:@"networkFold"]) all = item;
  BOOL may = [pane validateMenuItem:all] && [all.title isEqual:MVWord(@"Collapse All")];
  [pane menuChosen:all];
  NSString *none = stands(list);
  BOOL turns = [pane validateMenuItem:all] && [all.title isEqual:MVWord(@"Expand All")];
  [pane menuChosen:all];
  NSString *every = stands(list);
  pressRow(list, 0, NSEventModifierFlagOption);
  NSString *option = stands(list);
  // every host closed, the first one opened: the rows under it move down as they are
  pressRow(list, 0, 0);
  MVCheckNetworkGroupsHigh(list, @"and under a host opened over closed ones");
  pressRow(list, 0, 0);
  [pane choose:@"networkByNone"];
  BOOL off = ![pane validateMenuItem:all];
  MVCheck(@"folds: the menu bar closes every host and opens them again, as an Option-click does, and does nothing where the list has no groups", may && turns && off && [none isEqual:@"a.test 4 closed b.test 1 closed"] && [every isEqual:@"a.test 4 open #1 #3 #4 #5 b.test 1 open #2"] && [option isEqual:none], [NSString stringWithFormat:@"%d %d %d %@ | %@ | %@", may, turns, off, none, every, option]);
  MVNetworkMenuLeave(bar);
  [pane leaveHome];
}
