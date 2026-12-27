// The timeline of the Network window's list: each request's bar on one scale, those that ran at the same time joined and
// each where it began among them, what a bar says of a request that failed, was mocked or is under way, and that a
// request too short for its bar to tell says how long it took.
#import "Choices.h"
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "Passes.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Window.h"
#import "Words.h"

/// A request that began so many milliseconds after ten and took so long.
static NSMutableDictionary *ran(NSInteger number, NSInteger after, NSInteger ms) {
  NSMutableDictionary *e = [MVNetworkRequest(number, @"GET", [NSString stringWithFormat:@"https://api.shop.test/v2/items/%ld", (long)number], 200, ms) mutableCopy];
  e[@"at"] = [NSString stringWithFormat:@"2026-12-19T10:%02ld:%02ld.%03ldZ", (long)(after / 60000), (long)(after / 1000 % 60), (long)(after % 1000)];
  return e;
}

static MVNetworkSpanCell *spanOf(MVNetworkTable *list, NSString *request) {
  NSInteger row = (NSInteger)[[list.shown valueForKey:@"key"] indexOfObject:request];
  MVNetworkSpanCell *cell = [list.tableView viewAtColumn:[list.tableView columnWithIdentifier:@"timeline"] row:row makeIfNecessary:YES];
  [cell.window layoutIfNeeded];
  return cell;
}

static NSString *nameOf(MVNetworkTable *list) {
  return [list.tableView tableColumnWithIdentifier:@"timeline"].headerCell.stringValue;
}

/// Its bar as a check says it: from where to where, with a line where others ran with it and dots where it goes on.
static NSString *saidOf(MVNetworkTable *list, NSString *request) {
  MVNetworkSpanCell *cell = spanOf(list, request);
  return [NSString stringWithFormat:@"#%@ %.0f–%.0f of %.0f%@%@", request, NSMinX(cell.bar), NSMaxX(cell.bar), NSWidth(cell.bounds), cell.joined ? @" joined" : @"", cell.open ? @" open" : @""];
}

static NSString *allOf(MVNetworkTable *list) {
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  for (MVRow *row in list.shown)
    if (!row.header) [all addObject:saidOf(list, row.key)];
  return [[all componentsJoinedByString:@" | "] stringByAppendingFormat:@" | %@", nameOf(list)];
}

static BOOL near(double one, double other) {
  return fabs(one - other) <= 1;
}

/// Three that ran together, one alone and two together again, by when each began and by how long each took.
static void checkPlaces(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:MVNetworkProbing(@[ran(1, 0, 800), ran(2, 200, 400), ran(3, 500, 400), ran(4, 5000, 400), ran(5, 9000, 200), ran(6, 9100, 800)])];
  [pane.home layoutIfNeeded];
  NSRect a = spanOf(list, @"1").bar, b = spanOf(list, @"2").bar, c = spanOf(list, @"3").bar, d = spanOf(list, @"4").bar, e = spanOf(list, @"5").bar, f = spanOf(list, @"6").bar;
  double second = NSWidth(a) / 0.8;
  BOOL placed = near(NSMinX(b) - NSMinX(a), 0.2 * second) && near(NSMinX(c) - NSMinX(a), 0.5 * second) && near(NSMinX(d), NSMinX(a)) && near(NSMinX(e), NSMinX(a)) && near(NSMinX(f) - NSMinX(a), 0.1 * second);
  BOOL long_ = near(NSWidth(b), 0.4 * second) && near(NSWidth(d), NSWidth(b)) && near(NSWidth(e), 0.2 * second) && near(NSWidth(f), NSWidth(a));
  MVCheck(@"timeline: requests that ran together stand where each began among them, and one that ran alone at the start, all on one scale", placed && long_ && NSWidth(a) > 60, allOf(list));
  BOOL joined = spanOf(list, @"1").joined && spanOf(list, @"2").joined && spanOf(list, @"3").joined && !spanOf(list, @"4").joined && spanOf(list, @"5").joined && spanOf(list, @"6").joined;
  NSString *others = spanOf(list, @"2").toolTip, *alone = spanOf(list, @"4").toolTip, *one = spanOf(list, @"5").toolTip, *heard = [spanOf(list, @"2") accessibilityValue];
  MVCheck(@"timeline: those that ran together are joined, and each says how many ran with it", joined && [others isEqual:@"400 ms · 2 other requests ran at the same time"] && [alone isEqual:@"400 ms"] && [one isEqual:@"200 ms · 1 other request ran at the same time"] && [heard isEqual:@"400 ms, 2 other requests ran at the same time"], [@[others ?: @"none", alone ?: @"none", one ?: @"none", heard ?: @"none"] componentsJoinedByString:@" | "]);
  NSMenu *menu = list.columnMenu;
  [menu.delegate menuNeedsUpdate:menu];
  MVCheck(@"timeline: the column's name says how long its width is, and its item in the menu does not", [nameOf(list) isEqual:@"Timeline · 1 s"] && [menu itemWithTitle:@"Timeline"], nameOf(list));
  // by how long each took there is no order in time to show: the bars are compared from one line
  [list sortBy:@"ms"];
  [pane.home layoutIfNeeded];
  BOOL level = YES;
  for (MVRow *row in list.shown) level = level && near(NSMinX(spanOf(list, row.key).bar), NSMinX(a)) && !spanOf(list, row.key).joined;
  MVCheck(@"timeline: sorted by anything but when each began, every bar begins at the start and is as long as its request took", level && near(NSWidth(spanOf(list, @"1").bar), 0.8 * second), allOf(list));
  [list sortBy:@"at"];
  [pane choose:@"networkByHost"];
  [pane.home layoutIfNeeded];
  MVCheck(@"timeline: under groups every bar begins at the start", near(NSMinX(spanOf(list, @"3").bar), NSMinX(a)) && !spanOf(list, @"3").joined, allOf(list));
  [pane choose:@"networkByNone"];
}

/// What is told again every few seconds: the scale grows with a longer request, and each bar already there with it.
static void checkScale(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:MVNetworkProbing(@[ran(1, 0, 100), ran(2, 3000, 200)])];
  [pane.home layoutIfNeeded];
  double was = NSWidth(spanOf(list, @"2").bar);
  NSString *first = nameOf(list);
  [pane show:MVNetworkProbing(@[ran(1, 0, 100), ran(2, 3000, 200), ran(3, 6000, 1500)])];
  [pane.home layoutIfNeeded];
  double now = NSWidth(spanOf(list, @"2").bar);
  MVCheck(@"timeline: a longer request sets the scale of the rows already there too", [first isEqual:@"Timeline · 250 ms"] && [nameOf(list) isEqual:@"Timeline · 2 s"] && near(now, was / 8), [NSString stringWithFormat:@"%.1f at %@, %.1f at %@", was, first, now, nameOf(list)]);
  // one in twenty may pass the scale's end: the rest would be dots beside it
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (NSInteger i = 1; i < 40; i++) [many addObject:ran(i, i * 1000, 200)];
  [many addObject:ran(40, 41000, 45000)];
  [pane show:MVNetworkProbing(many)];
  [list.tableView scrollRowToVisible:39];
  [pane.home layoutIfNeeded];
  MVNetworkSpanCell *longest = spanOf(list, @"40");
  MVCheck(@"timeline: one request far longer than the rest goes on past the column's end, and leaves them their length", [nameOf(list) isEqual:@"Timeline · 250 ms"] && longest.open && NSMaxX(longest.bar) <= NSWidth(longest.bounds) && NSWidth(spanOf(list, @"39").bar) > 60, saidOf(list, @"40"));
}

static BOOL same(NSColor *one, NSColor *other) {
  NSColor *a = [one colorUsingColorSpace:NSColorSpace.sRGBColorSpace], *b = [other colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return fabs(a.redComponent - b.redComponent) + fabs(a.greenComponent - b.greenComponent) + fabs(a.blueComponent - b.blueComponent) < 0.02;
}

/// A bar in the hue of its request's mark, one still under way open at its end, and one a rule ended a mark of no length.
static void checkKinds(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSMutableDictionary *bad = ran(2, 1000, 300), *mocked = ran(3, 2000, 300), *under = ran(4, 3000, 300), *ended = ran(5, 4000, 0), *timeless = ran(6, 5000, 300), *held = ran(7, 6000, 300);
  bad[@"status"] = @500;
  mocked[@"how"] = @"mocked";
  under[@"inFlight"] = @YES;
  under[@"status"] = nil;
  ended[@"status"] = @0;
  ended[@"how"] = ended[@"error"] = @"failed";
  timeless[@"at"] = nil;
  held[@"status"] = nil;
  held[@"holding"] = @{@"at": @"request"};
  [pane show:MVNetworkProbing(@[ran(1, 0, 300), bad, mocked, under, ended, timeless, held])];
  [pane.home layoutIfNeeded];
  BOOL hues = same(spanOf(list, @"1").ink, MVQuietColor()) && same(spanOf(list, @"2").ink, MVMarkRed()) && same(spanOf(list, @"3").ink, MVAgent()) && same(spanOf(list, @"4").ink, MVQuietColor()) && same(spanOf(list, @"7").ink, MVMarkAmber());
  MVNetworkSpanCell *none = spanOf(list, @"5"), *lost = spanOf(list, @"6");
  BOOL shapes = !spanOf(list, @"1").open && spanOf(list, @"4").open && spanOf(list, @"7").open && NSWidth(none.bar) > 0 && NSWidth(none.bar) < 5 && !lost.joined && NSWidth(lost.bar) > 60;
  MVCheck(@"timeline: a bar has its request's hue, one under way or paused has no end, and one that a rule ended no length", hues && shapes, allOf(list));
}

/// Requests too short for their bars to tell apart: Duration has each one's own time at every width and text size, and
/// the bar tells a screen reader all that it tells the pointer.
static void checkShort(NSString *language) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *rows = list.tableView;
  [pane show:MVNetworkProbing(@[ran(1, 0, 1), ran(2, 2000, 3), ran(3, 4000, 9), ran(4, 6000, 61240), ran(5, 6100, 318)])];
  NSMutableArray<NSString *> *lost = [NSMutableArray array], *unheard = [NSMutableArray array];
  NSUInteger bars = 0;
  for (NSNumber *size in @[@(MVPaneTextSmall), @(MVPaneTextMedium), @(MVPaneTextLarge)])
    for (NSNumber *wide in @[@760, @900, @1240, @1440, @1600])
      for (NSString *open in @[@"", @"2"]) {
        MVSetPaneText((MVPaneText)size.integerValue);
        MVPumpUntil(3, ^BOOL {
          return !MVPassesDue();
        });
        // no narrower than a person can make it at that text size
        [pane.home setContentSize:NSMakeSize(MAX(wide.doubleValue, pane.home.contentMinSize.width), 700)];
        [pane chooseRequest:open];
        MVPump(0.05);
        [pane.home layoutIfNeeded];
        NSString *at = [NSString stringWithFormat:@"%@ wide, text %@%@", wide, size, open.length ? @", a card open" : @""];
        NSInteger took = [rows columnWithIdentifier:@"ms"];
        double ends = NSMaxX([rows rectOfColumn:took]), room = NSWidth(rows.enclosingScrollView.contentView.bounds);
        if (rows.tableColumns[(NSUInteger)took].hidden || ends > room + 0.5) [lost addObject:[NSString stringWithFormat:@"%@: ends at %.0f of %.0f", at, ends, room]];
        for (NSUInteger i = 0; i < list.shown.count; i++) {
          MVNetworkCell *cell = [rows viewAtColumn:took row:(NSInteger)i makeIfNecessary:YES];
          if (cell.cut || !cell.words.length) [lost addObject:[NSString stringWithFormat:@"%@: %@ cut", at, cell.words]];
          if ([rows tableColumnWithIdentifier:@"timeline"].hidden) continue;
          MVNetworkSpanCell *bar = spanOf(list, list.shown[i].key);
          bars++;
          NSString *heard = [bar accessibilityValue];
          if (!bar.toolTip.length || ![heard isEqual:[bar.toolTip stringByReplacingOccurrencesOfString:@" · " withString:@", "]] || ![heard hasPrefix:cell.words]) [unheard addObject:[NSString stringWithFormat:@"%@: %@ | %@ | %@", at, cell.words, bar.toolTip, heard]];
        }
      }
  MVSetPaneText(MVPaneTextSmall);
  [pane leaveHome];
  MVCheck([NSString stringWithFormat:@"timeline: Duration stands whole beside the bars and without them, at every width and text size, in %@", language], !lost.count, [lost componentsJoinedByString:@" / "]);
  MVCheck([NSString stringWithFormat:@"timeline: a bar tells a screen reader all that its tooltip says, its time first, in %@", language], bars >= 10 && !unheard.count, [NSString stringWithFormat:@"%lu bars; %@", (unsigned long)bars, [unheard componentsJoinedByString:@" / "]]);
}

void MVCheckNetworkTimeline(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1440, 700)];
  checkPlaces(pane);
  checkScale(pane);
  checkKinds(pane);
  [pane leaveHome];
  checkShort(@"English");
  MVTestTurkish(YES);
  checkShort(@"Turkish");
  MVTestTurkish(NO);
}
