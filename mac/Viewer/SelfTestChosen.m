// The row chosen has one look in each list of the app: a neutral ground in from the row's sides, and the app's own accent
// with white words while the keyboard is in the list. Four looks stood here before: the accent thinned, the neutral, the
// system's own blue, and a table's from edge to edge.
#import "SelfTestChosen.h"
#import "DataGrid.h"
#import "List.h"
#import "NetworkSources.h"
#import "Outline.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"
#import "Style.h"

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

/// What says something in a row, its words, its marks and its button, each with how far it must stand from the row's
/// ground: a word as a word, a mark as a mark, and a mark well over that for who asked for more contrast.
static void parts(NSView *view, NSMutableDictionary<NSString *, NSNumber *> *weak) {
  if (view.hidden || NSIsEmptyRect(view.bounds)) return;
  BOOL words = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).stringValue.length;
  words = words || ([view isKindOfClass:NSButton.class] && ((NSButton *)view).title.length);
  BOOL mark = [view isKindOfClass:MVInk.class] || [view isKindOfClass:MVSymbolButton.class] || ([view isKindOfClass:NSImageView.class] && ((NSImageView *)view).image);
  if (words || mark) {
    double reads = MVReadsInWindow(view);
    NSString *name = [view isKindOfClass:NSTextField.class] ? ((NSTextField *)view).stringValue : [view isKindOfClass:NSButton.class] ? ((NSButton *)view).title.length ? ((NSButton *)view).title : view.identifier
                                                                                                                                      : NSStringFromClass(view.class);
    if (reads < (words ? 4.5 : MVStrongContrast() ? 4
                                                  : 3)) weak[name ?: @"?"] = @(reads);
    return;
  }
  for (NSView *part in view.subviews) parts(part, weak);
}

void MVChosenLook(NSTableView *table, NSString *name, BOOL pill, NSMutableArray<NSString *> *wrong) {
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:0] byExtendingSelection:NO];
  // the table's own row once it has laid it out: one made because it was asked for before that is never told it is chosen
  __block NSTableRowView *row = nil;
  MVPumpUntil(5, ^BOOL {
    row = [table rowViewAtRow:0 makeIfNecessary:NO];
    return row.selected;
  });
  if (!row) return [wrong addObject:[name stringByAppendingString:@": no row"]];
  for (NSNumber *keyed in @[@NO, @YES]) {
    row.emphasized = keyed.boolValue;
    MVPump(0.05);
    // a table's row is told by its edge too with more contrast, which its corner is on
    __block NSColor *want = nil, *corner = NSColor.clearColor;
    [row.effectiveAppearance performAsCurrentDrawingAppearance:^{
      want = [keyed.boolValue ? MVFill() : MVChosenGround() colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
      if (!pill) corner = MVStrongContrast() ? [MVInkColor() colorUsingColorSpace:NSColorSpace.sRGBColorSpace] : want;
    }];
    NSArray<NSColor *> *ground = groundOf(row);
    if (!row.selected || !same(ground[0], want) || !same(ground[1], corner)) [wrong addObject:[NSString stringWithFormat:@"%@%@: %@ for %@", name, keyed.boolValue ? @", keyed" : @"", ground, want]];
    double reads = MVReadsInWindow([table viewAtColumn:MAX(0, [table columnWithIdentifier:@"path"]) row:0 makeIfNecessary:YES]);
    if (reads < 4.5) [wrong addObject:[NSString stringWithFormat:@"%@%@: words at %.2f", name, keyed.boolValue ? @", keyed" : @"", reads]];
    NSMutableDictionary<NSString *, NSNumber *> *weak = [NSMutableDictionary dictionary];
    for (NSInteger column = 0; column < table.numberOfColumns; column++) parts([table viewAtColumn:column row:0 makeIfNecessary:YES], weak);
    for (NSString *part in weak) [wrong addObject:[NSString stringWithFormat:@"%@%@: %@ at %.2f", name, keyed.boolValue ? @", keyed" : @"", part, weak[part].doubleValue]];
  }
  row.emphasized = NO;
}

static MVRow *rowOf(NSString *title, NSString *detail) {
  MVRow *row = [MVRow new];
  row.key = row.title = title;
  row.detail = detail;
  return row;
}

/// Each kind of row the app's lists have, by the list it stands in: a sidebar's that runs, one that starts and may be
/// stopped, and one of one line; a pane's with a mark, a dot and a button; a line of a log or a capture; and one that wraps.
static NSDictionary<NSString *, NSArray *> *kinds(void) {
  MVRow *runs = rowOf(@"iPhone 17 Pro", @"iOS 27.2 · Acme Agent");
  runs.symbol = @"iphone";
  runs.tint = MVAccent();
  runs.dot = MVGreen();
  runs.dotShape = @"play.fill";
  MVRow *starts = rowOf(@"Pixel 9", @"Starting");
  starts.symbol = @"smartphone";
  starts.waitsSince = [MVNow() dateByAddingTimeInterval:-9];
  starts.button = @"Stop";
  MVRow *place = rowOf(@"Help", @"");
  place.symbol = @"questionmark.circle";
  place.tint = MVAccent();
  place.low = YES;
  MVRow *app = rowOf(@"Shop", @"dev.appdyno.shop 1.4");
  app.symbol = @"app";
  app.dot = MVGreen();
  MVRow *pressed = rowOf(@"Shop", @"dev.appdyno.shop 1.4");
  pressed.symbol = @"app";
  pressed.button = @"Install";
  MVRow *line = rowOf(@"/v1/pay", @"");
  line.symbol = @"xmark.octagon.fill";
  line.tint = MVMarkRed();
  line.code = @"500";
  line.method = @"POST";
  line.ends = @"84 ms";
  MVRow *wraps = rowOf(@"Pay", @"This button says nothing to a screen reader, and its words are too pale on its ground");
  wraps.symbol = @"exclamationmark.triangle.fill";
  wraps.tint = MVMarkAmber();
  wraps.ends = @"×3";
  wraps.wraps = YES;
  return @{@"sidebar, runs": @[@"side", runs],
           @"sidebar, starts": @[@"side", starts],
           @"sidebar, a place": @[@"side", place],
           @"pane, an app": @[@"pane", app],
           @"pane, a button": @[@"pane", pressed],
           @"pane, wraps": @[@"pane", wraps],
           @"lines": @[@"lines", line]};
}

static MVOffscreenWindow *windowOf(NSView *view, NSAppearanceName look) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 160) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  window.appearance = [NSAppearance appearanceNamed:look];
  window.backgroundColor = MVPageColor();
  view.frame = window.contentView.bounds;
  [window.contentView addSubview:view];
  [window layoutIfNeeded];
  return window;
}

/// Every kind of list with its first row chosen, in one look: what does not read on the row's ground.
static void chosenIn(NSAppearanceName look, NSString *in, NSMutableArray<NSString *> *wrong) {
  NSDictionary<NSString *, NSArray *> *all = kinds();
  for (NSString *kind in all) {
    MVList *list = [[MVList alloc] initWithFrame:NSZeroRect];
    if ([all[kind][0] isEqual:@"side"]) [list useSidebarStyle];
    if ([all[kind][0] isEqual:@"lines"]) [list useLines];
    list.rows = @[all[kind][1]];
    MVOffscreenWindow *window = windowOf(list, look);
    MVChosenLook((NSTableView *)list.documentView, [NSString stringWithFormat:@"%@, %@", kind, in], YES, wrong);
    [window orderOut:nil];
  }
  MVOutline *outline = [[MVOutline alloc] initWithFrame:NSZeroRect];
  outline.rows = @[[MVOutlineRow rowKeyed:@"a" title:@"notes.json" detail:@"1 KB" symbol:@"doc"]];
  MVOffscreenWindow *window = windowOf(outline, look);
  MVChosenLook(outline.outlineView, [@"outline, " stringByAppendingString:in], YES, wrong);
  [window orderOut:nil];
  MVDataGrid *grid = [[MVDataGrid alloc] initWithFrame:NSZeroRect];
  [grid showColumns:@[@"id", @"name"] rows:@[@[@"1", @"Ada"], @[@"2", @"Grace"]]];
  window = windowOf(grid, look);
  MVChosenLook(grid.tableView, [@"table, " stringByAppendingString:in], NO, wrong);
  [window orderOut:nil];
}

void MVCheckChosen(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *strong in @[@NO, @YES]) {
    MVTestStrongContrast(strong.boolValue);
    for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua])
      chosenIn(look, [([look isEqual:NSAppearanceNameAqua] ? @"light" : @"dark") stringByAppendingString:strong.boolValue ? @" with more contrast" : @""], wrong);
  }
  MVTestStrongContrast(-1);
  MVCheck(@"chosen: the row chosen has one ground in each list of the app, and all it says reads on it, with the keyboard in the list and without, in light and dark, with more contrast too", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}
