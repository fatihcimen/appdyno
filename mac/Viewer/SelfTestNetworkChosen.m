// The row chosen has one look in each list of the Network window: a neutral ground, and the app's own accent with white
// words while the keyboard is in the list. A list of the sidebar and the rules has it as a pill, a table from edge to
// edge.
#import "NetworkSources.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"

/// What a row draws of itself, under its cells: the colour in its middle, and in its first corner, which a pill has round.
static NSArray<NSColor *> *groundOf(NSTableRowView *row) {
  NSMutableArray<NSColor *> *colors = [NSMutableArray array];
  NSBitmapImageRep *rep = MVTwoPixels(row.bounds.size);
  [NSGraphicsContext saveGraphicsState];
  NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
  [row.effectiveAppearance performAsCurrentDrawingAppearance:^{
    [row drawSelectionInRect:row.bounds];
  }];
  [NSGraphicsContext restoreGraphicsState];
  [colors addObject:[rep colorAtX:rep.pixelsWide / 2 y:rep.pixelsHigh / 2] ?: NSColor.clearColor];
  [colors addObject:[rep colorAtX:0 y:0] ?: NSColor.clearColor];
  return colors;
}

/// The same colour, as a picture's 8 bits hold it: by its numbers, which the picture has as they were drawn and tells as
/// of a space of its own.
static BOOL same(NSColor *x, NSColor *y) {
  if (x.numberOfComponents != 4 || y.numberOfComponents != 4) return x.alphaComponent < 0.01 && y.alphaComponent < 0.01;
  if (x.alphaComponent < 0.01 && y.alphaComponent < 0.01) return YES;
  return fabs(x.redComponent - y.redComponent) < 0.06 && fabs(x.greenComponent - y.greenComponent) < 0.06 && fabs(x.blueComponent - y.blueComponent) < 0.06 && fabs(x.alphaComponent - y.alphaComponent) < 0.02;
}

/// What is wrong with the row chosen of a list, with the keyboard in it and without.
static void look(NSTableView *table, NSString *name, BOOL pill, NSMutableArray<NSString *> *wrong) {
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:0] byExtendingSelection:NO];
  MVPump(0.05);
  NSTableRowView *row = [table rowViewAtRow:0 makeIfNecessary:YES];
  if (!row) return [wrong addObject:[name stringByAppendingString:@": no row"]];
  for (NSNumber *keyed in @[@NO, @YES]) {
    row.emphasized = keyed.boolValue;
    MVPump(0.05);
    __block NSColor *want = nil;
    [row.effectiveAppearance performAsCurrentDrawingAppearance:^{
      want = [keyed.boolValue ? MVFill() : MVRule(0.1) colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    }];
    NSArray<NSColor *> *ground = groundOf(row);
    if (!row.selected || !same(ground[0], want) || !same(ground[1], pill ? NSColor.clearColor : want)) [wrong addObject:[NSString stringWithFormat:@"%@%@: %@ for %@", name, keyed.boolValue ? @", keyed" : @"", ground, want]];
    double reads = MVReadsInWindow([table viewAtColumn:table.numberOfColumns > 1 ? [table columnWithIdentifier:@"path"] : 0 row:0 makeIfNecessary:YES]);
    if (reads < 4.5) [wrong addObject:[NSString stringWithFormat:@"%@%@: words at %.2f", name, keyed.boolValue ? @", keyed" : @"", reads]];
  }
  row.emphasized = NO;
}

/// The field under a view whose words hold these.
static NSTextField *_Nullable fieldOf(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue containsString:words]) return (NSTextField *)view;
  for (NSView *part in view.subviews) {
    NSTextField *found = fieldOf(part, words);
    if (found) return found;
  }
  return nil;
}

void MVCheckNetworkChosen(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSString *weights = nil;
  for (NSAppearanceName name in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    MVNetworkPane *pane = [MVNetworkPane new];
    pane.onSend = ^(__unused NSDictionary *message) {
    };
    [pane openWindow:YES];
    [pane.home setContentSize:NSMakeSize(1280, 700)];
    pane.home.appearance = [NSAppearance appearanceNamed:name];
    NSMutableDictionary *m = [MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5)]) mutableCopy];
    m[@"rules"] = @[@{@"id": @"r1",
                      @"rule": @"a.test/ok status=503",
                      @"hits": @2,
                      @"form": @{@"does": @"answer",
                                 @"host": @"a.test",
                                 @"path": @"/ok",
                                 @"status": @503}}];
    [pane show:m];
    MVPump(0.05);
    MVNetworkTable *list = [pane valueForKey:@"_list"];
    look(((MVNetworkSources *)[pane valueForKey:@"_sources"]).tableView, @"sidebar", YES, wrong);
    look(list.tableView, @"requests", NO, wrong);
    [list selectKey:@"1"];
    NSString *body = @"{\"id\":1,\"name\":\"Ada\"}";
    [pane show:@{@"op": @"network",
                 @"detail": @{@"id": @1,
                              @"lines": @[],
                              @"request": MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5),
                              @"kept": @YES,
                              @"requestHeaders": @[],
                              @"responseHeaders": @[],
                              @"responseBody": body,
                              @"responseBodySize": @(body.length)}}];
    MVNetworkChooseTab([pane valueForKey:@"_detailView"], @"networkResponse");
    MVPump(0.05);
    look((NSTableView *)MVViewNamed([pane valueForKey:@"_detailView"], @"networkTreeRows"), @"tree", NO, wrong);
    [pane openRules];
    NSTableView *rules = [pane.rules valueForKey:@"_table"];
    look(rules, @"rules", YES, wrong);
    NSTextField *says = fieldOf([rules viewAtColumn:0 row:0 makeIfNecessary:YES], @"/ok");
    NSFont *chosen = says.font;
    [rules deselectAll:nil];
    weights = [NSString stringWithFormat:@"%@, then %@", chosen.fontName, says.font.fontName];
    if (![chosen isEqual:[NSFont systemFontOfSize:13 weight:NSFontWeightSemibold]] || ![says.font isEqual:[NSFont systemFontOfSize:13 weight:NSFontWeightRegular]]) [wrong addObject:weights];
    [pane leaveHome];
  }
  MVCheck(@"chosen: the row chosen in the sidebar, the requests, a body's tree and the rules has one ground, neutral, and the app's accent with the keyboard in the list, its words read on both, in light and dark", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}
