// The Network window's forms and rows as the sweep looks at them, over the requests it has shown: the conditions of the
// list with the form of one, the time taken on the line over it, the columns a person added with the form of those, the
// forms of a body, the marks, and a request sent again several times.
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "NetworkSpread.h"
#import "NetworkWhere.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

/// A form in a popover over what it was opened from: `named`, a part of it. AppKit keeps a popover within a screen's
/// width, and the window it points from is kept far past one: it stands over it again, as a person has it.
static NSView *_Nullable lookOver(NSView *from, NSString *named, NSString *surface) {
  __block NSView *part = nil;
  BOOL stands = MVPumpUntil(2, ^BOOL {
    for (NSWindow *window in NSApp.windows)
      if (!part && window.isVisible && window != from.window) part = MVFindNamed(window.contentView, named);
    return part != nil;
  });
  // it grows in as it shows: its picture waits until it stands whole
  MVPump(0.4);
  if (!stands || !part.window) {
    MVSweepMissing(surface);
    return nil;
  }
  NSRect at = [from.window convertRectToScreen:[from convertRect:from.bounds toView:nil]];
  [part.window setFrameOrigin:NSMakePoint(round(NSMidX(at) - NSWidth(part.window.frame) / 2), NSMinY(part.window.frame))];
  MVSweepLook(part.window, surface);
  return part;
}

/// When the requests came, over the list, and a time taken on it.
static void sweepSpread(MVNetworkPane *pane) {
  NSMutableArray<NSNumber *> *all = [NSMutableArray array], *bad = [NSMutableArray array];
  for (NSUInteger i = 0; i < 60; i++) {
    [all addObject:@(i % 4 ? 0 : i % 9 + 1)];
    [bad addObject:@(i % 12 ? 0 : 1)];
  }
  [pane takeSpread:@{@"spread": @{@"from": @1797760800000, @"step": @500, @"all": all, @"bad": bad}}];
  MVNetworkSpread *line = [pane valueForKey:@"_spread"];
  [line accessibilityPerformDecrement];
  MVSweepLook(pane.home, @"window: network requests over time");
  [line accessibilityPerformIncrement];
  [(NSButton *)MVFindNamed([pane valueForKey:@"_conditions"], @"networkWhereClear") performClick:nil];
  [pane takeSpread:nil];
}

static void sweepConditions(MVNetworkPane *pane) {
  MVNetworkWhereBar *bar = [pane valueForKey:@"_conditions"];
  for (NSDictionary *one in @[@{@"field": @"status", @"is": @"is", @"value": @"2xx"}, @{@"field": @"json", @"name": @"$.error.code", @"is": @"there"}, @{@"field": @"ms", @"is": @"over", @"value": @"500 ms"}]) [pane act:@"networkWhere" field:one];
  MVSweepLook(pane.home, @"window: network conditions");
  MVScopeMenu *second = (MVScopeMenu *)MVFindNamed(bar, @"networkWhere.1");
  second.onOpen();
  [(NSButton *)lookOver(second, @"networkWhereSet", @"popover: network condition") performClick:nil];
  [(NSButton *)MVFindNamed(bar, @"networkWhereClear") performClick:nil];
}

/// An item of the columns' menu pressed.
static void columnItem(MVNetworkTable *list, NSString *title) {
  NSMenu *menu = list.columnMenu;
  [menu.delegate menuNeedsUpdate:menu];
  NSInteger at = [menu indexOfItemWithTitle:MVWord(title)];
  if (at >= 0) [menu performActionForItemAtIndex:at];
}

static void sweepColumns(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  for (NSDictionary *one in @[@{@"field": @"json", @"name": @"$.error.code"}, @{@"field": @"header", @"name": @"X-Trace"}]) [pane act:@"networkColumn" field:one];
  MVSweepLook(pane.home, @"window: network columns of a person's own");
  columnItem(list, @"Add Column…");
  NSView *add = lookOver(list.tableView.headerView, @"networkColumnAdd", @"popover: network column");
  // added, as a person leaves it: one put away by its window alone would still stand in the window's tree
  NSTextField *name = (NSTextField *)MVFindNamed(add.window.contentView, @"networkColumnName");
  name.stringValue = @"X-Cache";
  [name.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:name]];
  [(NSButton *)add performClick:nil];
  columnItem(list, @"Restore Default Columns");
}

/// A body of XML laid out and as its bytes, and the cookies of its request under its headers.
static void sweepForms(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVRow *row = list.rows.firstObject;
  if (!row.key) return MVSweepMissing(@"window: network body laid out");
  NSString *xml = @"<order id=\"3\"><item><name>Tea</name></item><token>•••</token></order>";
  [pane chooseRequest:row.key];
  [pane show:@{@"op": @"network",
               @"detail": @{@"id": @(row.key.integerValue),
                            @"kept": @YES,
                            @"request": row.entry ?: @{},
                            @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"application/xml"}],
                            @"responseCookies": @[@{@"name": @"sid", @"value": @"•••", @"about": @"Path=/; HttpOnly"}],
                            @"responseBody": xml,
                            @"responseBodySize": @(xml.length)}}];
  MVNetworkChooseTab(card, @"networkResponse");
  MVPump(0.1);
  MVSweepLook(pane.home, @"window: network body laid out");
  [(NSButton *)MVFindControl(card, @"networkBytes") performClick:nil];
  MVPump(0.1);
  MVSweepLook(pane.home, @"window: network body as bytes");
  [(NSButton *)MVFindControl(card, @"networkLaid") performClick:nil];
  MVNetworkChooseTab(card, @"networkHeaders");
  MVPump(0.1);
  MVSweepLook(pane.home, @"window: network cookies");
}

/// Two requests marked, one of them with a note, and the note's form.
static void sweepMarks(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSArray<NSString *> *keys = [list.rows valueForKey:@"key"];
  if (keys.count < 2) return MVSweepMissing(@"window: network marks");
  [pane showMarks:@{@"marks": @{keys[0]: @{@"color": @"green"}, keys[1]: @{@"color": @"red", @"note": @"Asked twice in one second"}}}];
  [pane chooseRequest:keys[1]];
  MVPump(0.1);
  MVSweepLook(pane.home, @"window: network marks");
  [pane act:@"networkNote" on:keys[1]];
  [(NSButton *)lookOver(list, @"networkNoteSave", @"popover: network note") performClick:nil];
  [pane showMarks:@{}];
}

/// A request sent again several times: asked for over the list, as it goes, and as it ended.
static void sweepRuns(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSDictionary *entry = nil;
  for (MVRow *row in list.shown)
    if (!entry && row.entry && ![pane whyOff:@"networkRepeatSome" on:row.key]) entry = row.entry;
  if (!entry) return MVSweepMissing(@"popover: network repeats");
  [pane repeatSome:entry at:list];
  NSButton *go = (NSButton *)lookOver(list, @"networkRunsGo", @"popover: network repeats asked for");
  NSMutableArray<NSDictionary *> *done = [NSMutableArray array];
  for (NSInteger i = 0; i < 6; i++) {
    NSMutableDictionary *one = [@{@"id": @(900 + i),
                                  @"status": @(i == 3 ? 503 : 200),
                                  @"ms": @(90 + i * 31)} mutableCopy];
    if (i == 3) one[@"unlike"] = @YES;
    [done addObject:one];
  }
  NSMutableDictionary *runs = [@{@"id": @([entry[@"id"] integerValue]),
                                 @"times": @10,
                                 @"atOnce": @2,
                                 @"done": done,
                                 @"kinds": @2} mutableCopy];
  [pane show:@{@"op": @"network", @"runs": runs}];
  lookOver(list, @"networkRunsGo", @"popover: network repeats as they go");
  runs[@"over"] = runs[@"stopped"] = @YES;
  runs[@"differ"] = @[@"$.items[0].price", @"$.updatedAt"];
  [pane show:@{@"op": @"network", @"runs": runs}];
  lookOver(list, @"networkRunsGo", @"popover: network repeats at their end");
  // over, it closes as a person presses elsewhere
  [go.window cancelOperation:nil];
  MVPump(0.3);
}

void MVSweepNetworkMore(MVNetworkPane *pane) {
  sweepSpread(pane);
  sweepConditions(pane);
  sweepColumns(pane);
  sweepForms(pane);
  sweepMarks(pane);
  sweepRuns(pane);
}
