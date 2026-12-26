// The finish of the parts every window shares, drawn and measured: where the light on a device falls from, what a button
// that cannot be pressed looks like, and words that stand whole and in the size a person chose.
#import "SelfTestFinish.h"
#import "Choices.h"
#import "List.h"
#import "Place.h"
#import "Window.h"
#import "WindowParts.h"

/// The bar of a device's own window has no line of a sidebar it does not have, and its name stands by its buttons.
static void checkOwnBar(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"Pixel 9 Pro XL"}];
  [window.nsWindow setContentSize:NSMakeSize(1240, 820)];
  MVPump(0.3);
  NSView *title = [window.bar valueForKey:@"_lines"], *zoom = [window.nsWindow standardWindowButton:NSWindowZoomButton];
  double gap = NSMinX([title convertRect:title.bounds toView:nil]) - NSMaxX([zoom convertRect:zoom.bounds toView:nil]);
  BOOL line = [[window.nsWindow.toolbar.items valueForKey:@"itemIdentifier"] containsObject:NSToolbarSidebarTrackingSeparatorItemIdentifier];
  MVCheck(@"toolbar: a device's own window has no sidebar's line, and its name stands by the window's buttons", !line && gap > 0 && gap < 40, [NSString stringWithFormat:@"line %@, %.0f points past the buttons", line ? @"yes" : @"no", gap]);
  [window.nsWindow orderOut:nil];
}

/// The light comes from above: a device's shadows fall down its stage, which its flipped layer counts as above 0.
static void checkShadows(void) {
  MVFrameView *frame = [[MVFrameView alloc] initWithFrame:NSMakeRect(0, 0, 460, 940)];
  frame.showsFrame = YES;
  frame.spec = MVFrameSpecOf(@"iPhone 17 Pro", @"ios", nil, CGSizeMake(1206, 2622));
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL down = YES;
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    frame.appearance = [NSAppearance appearanceNamed:look];
    [frame layOutScreen:CGSizeMake(402, 874) in:frame.frame];
    CALayer *layer = frame.layer;
    down = down && (layer.shadowOffset.height > 0) == frame.isFlipped && layer.shadowOpacity > 0;
    [said addObject:[NSString stringWithFormat:@"%.0f down, %.2f", layer.shadowOffset.height, layer.shadowOpacity]];
  }
  MVCheck(@"frame: a device's shadow falls below it, darker on a dark stage", down && ![said[0] isEqual:said[1]], [said componentsJoinedByString:@"; "]);
}

/// How far the strongest colour a view draws stands from a grey, from 0 to 1: a dark grey with a little blue in it is one
/// still, where a saturation would call it a colour.
static double colourOf(NSView *view) {
  NSBitmapImageRep *rep = [view bitmapImageRepForCachingDisplayInRect:view.bounds];
  [view cacheDisplayInRect:view.bounds toBitmapImageRep:rep];
  double most = 0;
  for (NSInteger y = 0; y < rep.pixelsHigh; y += 2)
    for (NSInteger x = 0; x < rep.pixelsWide; x += 2) {
      NSColor *at = [[rep colorAtX:x y:y] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
      double parts[] = {at.redComponent, at.greenComponent, at.blueComponent};
      most = MAX(most, (MAX(MAX(parts[0], parts[1]), parts[2]) - MIN(MIN(parts[0], parts[1]), parts[2])) * at.alphaComponent);
    }
  return most;
}

/// A button that cannot be pressed has no colour, whichever kind it is, and one that can has its own.
static void checkDisabled(void) {
  NSMutableArray<NSString *> *lit = [NSMutableArray array], *pale = [NSMutableArray array];
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    MVAccentButton *remove = MVPlacePrimary(@"Remove", @"finishRemove", NSApp, @selector(terminate:));
    remove.hasDestructiveAction = YES;
    NSDictionary<NSString *, NSButton *> *kinds = @{@"main": MVPlacePrimary(@"Save", @"finishSave", NSApp, @selector(terminate:)),
                                                    @"tinted": MVPlaceMain(@"Open", @"finishOpen", NSApp, @selector(terminate:)),
                                                    @"destructive": remove};
    for (NSString *kind in kinds) {
      NSButton *button = kinds[kind];
      button.appearance = [NSAppearance appearanceNamed:look];
      if (colourOf(button) < 0.1) [pale addObject:kind];
      button.enabled = NO;
      double most = colourOf(button);
      if (most > 0.06) [lit addObject:[NSString stringWithFormat:@"%@ %.2f", kind, most]];
    }
  }
  MVCheck(@"buttons: one that cannot be pressed is plain, whichever kind it is", !lit.count && !pale.count, [NSString stringWithFormat:@"still coloured: %@; pale while pressed: %@", [lit componentsJoinedByString:@", "], [pale componentsJoinedByString:@", "]]);
}

/// A list of lines at each size of text: its row's words at the pane's size, chosen or not, and its method whole.
static void checkLines(void) {
  NSMutableArray<NSString *> *small = [NSMutableArray array], *cut = [NSMutableArray array];
  for (NSNumber *size in @[@(MVPaneTextSmall), @(MVPaneTextLarge)]) {
    MVSetPaneText((MVPaneText)size.integerValue);
    MVList *list = [[MVList alloc] initWithFrame:NSMakeRect(0, 0, 288, 200)];
    [list useLines];
    NSMutableArray<MVRow *> *rows = [NSMutableArray array];
    for (NSString *method in @[@"OPTIONS", @"CONNECT", @"GET"]) {
      MVRow *row = [MVRow new];
      row.key = row.title = [@"/v1/" stringByAppendingString:method.lowercaseString];
      row.method = method;
      row.code = @"200";
      row.ends = @"84 ms";
      [rows addObject:row];
    }
    list.rows = rows;
    NSTableView *table = (NSTableView *)list.documentView;
    [list layoutSubtreeIfNeeded];
    [table selectRowIndexes:[NSIndexSet indexSetWithIndex:1] byExtendingSelection:NO];
    for (NSInteger at = 0; at < table.numberOfRows; at++) {
      MVRowView *view = [table rowViewAtRow:at makeIfNecessary:YES];
      [view layoutSubtreeIfNeeded];
      MVRowCell *cell = [view viewAtColumn:0];
      double points = cell.title.font.pointSize, wants = MVPaneFont(13, NSFontWeightRegular).pointSize;
      if (fabs(points - wants) > 0.01) [small addObject:[NSString stringWithFormat:@"%.1f of %.1f", points, wants]];
      NSTextField *method = cell.figures[1];
      if (NSWidth(method.frame) < method.attributedStringValue.size.width) [cut addObject:[NSString stringWithFormat:@"%@ %.1f of %.1f", method.stringValue, NSWidth(method.frame), method.attributedStringValue.size.width]];
    }
  }
  MVSetPaneText(MVPaneTextSmall);
  MVCheck(@"lists: a line's words are of the text size chosen, as its figures are", !small.count, [small componentsJoinedByString:@", "]);
  MVCheck(@"lists: a line says its method whole at each text size, the longest there is", !cut.count, [cut componentsJoinedByString:@", "]);
}

void MVCheckFinish(void) {
  checkOwnBar();
  checkShadows();
  checkDisabled();
  checkLines();
}
