// The columns a person adds to the Network window's list: asked from the menu of the columns' names and from a field of a
// card, filled by the parent for the requests listed, sorted as any column is, kept for the next window and taken away.
#import "NetworkColumns.h"
#import "NetworkOwn.h"
#import "NetworkSources.h"
#import "NetworkWidths.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSArray<NSDictionary *> *listed(NSString *day) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (int i = 1; i <= 3; i++) {
    NSMutableDictionary *one = [MVNetworkRequest(i, @"GET", @"https://api.test/a", 200, 5) mutableCopy];
    one[@"at"] = [NSString stringWithFormat:@"%@T09:41:0%d.000Z", day, i];
    [all addObject:one];
  }
  NSMutableDictionary *open = [all[2] mutableCopy];
  open[@"id"] = @4;
  open[@"inFlight"] = @YES;
  return [all arrayByAddingObject:open];
}

static MVNetworkTable *listOf(MVNetworkPane *pane) {
  return [pane valueForKey:@"_list"];
}

static MVNetworkPane *opened(NSMutableArray<NSDictionary *> *asks) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(NSDictionary *message) {
    if ([message[@"name"] isEqual:@"networkCells"]) [asks addObject:message];
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1280, 760)];
  [pane show:MVNetworkProbing(listed(@"2026-12-20"))];
  MVPump(0.05);
  return pane;
}

static NSMenuItem *item(MVNetworkTable *list, NSString *title) {
  NSMenu *menu = list.columnMenu;
  [menu.delegate menuNeedsUpdate:menu];
  return [menu itemWithTitle:MVWord(title)];
}

static void press(NSMenuItem *_Nullable one) {
  if (one) [one.menu performActionForItemAtIndex:[one.menu indexOfItem:one]];
}

/// The form's field chosen and its name written, and Add pressed where it can be.
static BOOL add(MVNetworkTable *list, NSString *field, NSString *name) {
  press(item(list, @"Add Column…"));
  MVPumpUntil(1, ^BOOL { return MVNetworkFormPart(@"networkColumnName") != nil; });
  NSPopUpButton *choice = (NSPopUpButton *)MVNetworkFormPart(@"networkColumnField");
  [choice selectItemAtIndex:[choice indexOfItemWithRepresentedObject:field]];
  [choice sendAction:choice.action to:choice.target];
  NSTextField *words = (NSTextField *)MVNetworkFormPart(@"networkColumnName");
  words.stringValue = name;
  [(id<NSTextFieldDelegate>)words.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:words]];
  NSButton *set = (NSButton *)MVNetworkFormPart(@"networkColumnAdd");
  BOOL can = set.enabled;
  [set performClick:nil];
  MVPump(0.05);
  return can;
}

static NSString *wordsOf(MVNetworkTable *list, NSString *column) {
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  NSInteger at = [list.tableView columnWithIdentifier:column];
  for (NSInteger row = 0; at >= 0 && row < list.tableView.numberOfRows; row++) [all addObject:((MVNetworkCell *)[list.tableView viewAtColumn:at row:row makeIfNecessary:YES]).words];
  return [all componentsJoinedByString:@"|"];
}

static void checkAdded(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *asks) {
  MVNetworkTable *list = listOf(pane);
  BOOL header = add(list, @"header", @"X-Trace");
  NSDictionary *first = asks.lastObject;
  NSTableColumn *column = [list.tableView tableColumnWithIdentifier:@"header:X-Trace"];
  MVCheck(@"own columns: Add Column… in the menu of their names asks for a header, and what ended is asked of, the latest first", header && column && !column.hidden && [column.title isEqual:@"X-Trace"] && [first[@"columns"] isEqual:(@[@{@"field": @"header", @"name": @"X-Trace"}])] && [first[@"ids"] isEqual:(@[@3, @2, @1])], [NSString stringWithFormat:@"%d %@ %@", header, column.title, first]);
  [pane show:@{@"op": @"network",
               @"cells": @{@"columns": first[@"columns"] ?: @[],
                           @"of": @{@"1": @[@"t 10"], @"2": @[@"•••"], @"3": @[NSNull.null]}}}];
  NSUInteger asked = asks.count;
  [pane show:MVNetworkProbing(listed(@"2026-12-20"))];
  MVCheck(@"own columns: each shows what its request says, its dots where that is hidden, and is asked of once", [wordsOf(list, @"header:X-Trace") isEqual:@"t 10|•••||"] && asks.count == asked, [NSString stringWithFormat:@"%@, %lu asks", wordsOf(list, @"header:X-Trace"), (unsigned long)asks.count]);
  BOOL wrong = add(list, @"json", @"$.a[");
  NSView *note = MVNetworkFormPart(@"networkColumnWrong");
  MVCheck(@"own columns: what is no path is said so, and is not added", !wrong && note && list.tableView.numberOfColumns == 12, [(NSTextField *)note stringValue]);
  add(list, @"json", @"$.price");
  NSDictionary *second = asks.lastObject;
  [pane show:@{@"op": @"network",
               @"cells": @{@"columns": second[@"columns"] ?: @[],
                           @"of": @{@"1": @[NSNull.null, @"9"], @"2": @[NSNull.null, @"100"], @"3": @[NSNull.null, @"20"]}}}];
  [list sortBy:@"json:$.price"];
  MVPump(0.05);
  MVCheck(@"own columns: a JSON value is named by its path, and sorts its figures as numbers", [[list.tableView tableColumnWithIdentifier:@"json:$.price"].title isEqual:@"price"] && [wordsOf(list, @"json:$.price") isEqual:@"|9|20|100"], [NSString stringWithFormat:@"%@ %@", second, wordsOf(list, @"json:$.price")]);
  [list sortBy:@"at"];
}

/// A capture begun again numbers its requests anew: what was told of another's stands on none of them.
static void checkAnew(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *asks) {
  NSUInteger was = asks.count;
  [pane show:MVNetworkProbing(listed(@"2026-12-21"))];
  MVCheck(@"own columns: another capture's requests by the same numbers are asked of anew", asks.count == was + 1 && [wordsOf(listOf(pane), @"json:$.price") isEqual:@"|||"], wordsOf(listOf(pane), @"json:$.price"));
}

static void checkKept(MVNetworkPane *pane) {
  MVNetworkTable *list = listOf(pane), *next = [[MVNetworkTable alloc] initWithFrame:NSMakeRect(0, 0, 1240, 400)];
  MVNetworkWidths *widths = [list valueForKey:@"_widths"], *nexts = [next valueForKey:@"_widths"];
  [pane act:@"networkColumn" field:@{@"field": @"header", @"name": @"Content-Type"}];
  [list.tableView moveColumn:[list.tableView columnWithIdentifier:@"header:Content-Type"] toColumn:2];
  nexts.chosen = widths.chosen;
  BOOL stands = [next.tableView columnWithIdentifier:@"header:Content-Type"] == 2 && [next.tableView tableColumnWithIdentifier:@"json:$.price"];
  press([item(list, @"Remove Column").submenu itemWithTitle:@"price"]);
  BOOL removed = ![list.tableView tableColumnWithIdentifier:@"json:$.price"] && [list.tableView tableColumnWithIdentifier:@"header:X-Trace"];
  press(item(list, @"X-Trace"));
  BOOL hidden = [list.tableView tableColumnWithIdentifier:@"header:X-Trace"].hidden;
  [pane act:@"networkColumn" field:@{@"field": @"header", @"name": @"x-trace"}];
  BOOL back = ![list.tableView tableColumnWithIdentifier:@"header:X-Trace"].hidden && ![list.tableView tableColumnWithIdentifier:@"header:x-trace"];
  press(item(list, @"Restore Default Columns"));
  BOOL none = list.tableView.numberOfColumns == 11 && !item(list, @"Remove Column");
  MVCheck(@"own columns: one made of a card's field stands in the next window where it was moved, is hidden and shown, removed alone, and gone with the defaults", stands && removed && hidden && back && none, [NSString stringWithFormat:@"%d%d%d%d%d", stands, removed, hidden, back, none]);
}

void MVCheckNetworkOwn(void) {
  NSMutableArray<NSDictionary *> *asks = [NSMutableArray array];
  MVNetworkPane *pane = opened(asks);
  MVCheck(@"own columns: with none added nothing is asked of any request", !asks.count, asks.description);
  checkAdded(pane, asks);
  checkAnew(pane, asks);
  checkKept(pane);
  [pane leaveHome];
}
