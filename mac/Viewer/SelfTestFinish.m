// The finish of the parts every window shares, drawn and measured: where the light on a device falls from, what a button
// that cannot be pressed looks like, and words that stand whole and in the size a person chose.
#import "SelfTestFinish.h"
#import "Choices.h"
#import "List.h"
#import "Network.h"
#import "NetworkSources.h"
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

/// A key of the frame let go of off it is not pressed, as any button of a Mac: a person who thinks better of Lock slides
/// off it. A key is a few points thick, so a hand that slips a little is still on it.
static void checkKeyLetGo(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 460, 940) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
  window.releasedWhenClosed = NO;
  MVFrameView *frame = [[MVFrameView alloc] initWithFrame:NSMakeRect(0, 0, 460, 940)];
  MVView *screen = [MVView new];
  screen.inputOn = screen.armed = YES;
  [frame addSubview:screen];
  frame.screen = screen;
  frame.showsFrame = YES;
  frame.spec = MVFrameSpecOf(@"iPhone 17 Pro", @"ios", nil, CGSizeMake(1206, 2622));
  [window.contentView addSubview:frame];
  [frame layOutScreen:CGSizeMake(402, 874) in:frame.frame];
  NSMutableArray<NSString *> *pressed = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"button"]) [pressed addObject:message[@"name"]];
  });
  NSView *lock = nil;
  for (NSView *key in [frame valueForKey:@"_keys"])
    if ([[key valueForKey:@"name"] isEqual:@"lock"]) lock = key;
  NSMutableArray<NSString *> *came = [NSMutableArray array];
  for (NSNumber *off in @[@0, @5, @60]) {
    [pressed removeAllObjects];
    NSPoint on = [lock convertPoint:NSMakePoint(NSMidX(lock.bounds), NSMidY(lock.bounds)) toView:nil], to = NSMakePoint(on.x - off.doubleValue, on.y);
    NSEvent * (^event)(NSEventType, NSPoint) = ^(NSEventType type, NSPoint at) {
      return [NSEvent mouseEventWithType:type location:at modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
    };
    [lock mouseDown:event(NSEventTypeLeftMouseDown, on)];
    [lock mouseDragged:event(NSEventTypeLeftMouseDragged, to)];
    [lock mouseUp:event(NSEventTypeLeftMouseUp, to)];
    [came addObject:[NSString stringWithFormat:@"%@ off: %@", off, [pressed componentsJoinedByString:@" "]]];
  }
  MVTapEmits(nil);
  MVCheck(@"frame: a key let go of off it presses nothing, and one a hand slipped a little on is pressed", [came isEqual:@[@"0 off: lock", @"5 off: lock", @"60 off: "]], [came componentsJoinedByString:@"; "]);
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

static MVOffscreenWindow *windowOf(NSView *view) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 400, 120) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  window.contentView.wantsLayer = YES;
  [window.contentView addSubview:view];
  [window layoutIfNeeded];
  // a view has its layer once it is drawn
  [window displayIfNeeded];
  return window;
}

static NSEvent *crosses(NSView *view, NSEventType type) {
  return [NSEvent enterExitEventWithType:type location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:view.window.windowNumber context:nil eventNumber:0 trackingNumber:0 userData:NULL];
}

/// A button that is a symbol alone answers the pointer as the system's own do, and lets go of it as it leaves, or as the
/// button can no longer be pressed or seen.
static void checkPointer(void) {
  MVSymbolButton *button = [MVSymbolButton buttonNamed:@"finishCopy" symbol:@"doc.on.doc" size:14 label:@"Copy" target:NSApp action:@selector(terminate:)];
  button.frame = NSMakeRect(20, 20, 24, 24);
  MVOffscreenWindow *window = windowOf(button);
  NSEvent *comes = crosses(button, NSEventTypeMouseEntered), *goes = crosses(button, NSEventTypeMouseExited);
  NSMutableString *seen = [NSMutableString string];
  void (^see)(void) = ^{
    [seen appendString:button.pointed ? @"1" : @"0"];
  };
  see();
  [button mouseEntered:comes];
  see();
  [button mouseExited:goes];
  see();
  [button mouseEntered:comes];
  button.enabled = NO;
  see();
  [button mouseEntered:comes];
  see();
  button.enabled = YES;
  [button mouseEntered:comes];
  button.hidden = YES;
  see();
  MVCheck(@"pointer: a symbol's plate comes under the pointer and goes with it, and none is left on one turned off or hidden", [seen isEqual:@"010000"] && button.trackingAreas.count, seen);
  [window close];
}

/// The plate under the section chosen goes to the next one; for a person who asked for less motion it is there at once.
static void checkPlate(void) {
  MVSegments *segments = [[MVSegments alloc] initWithNames:@[@"finishOne", @"finishTwo", @"finishThree"] titles:@[@"Headers", @"Request", @"Response"]];
  segments.frame = NSMakeRect(20, 20, 300, 24);
  MVOffscreenWindow *window = windowOf(segments);
  NSView *plate = [segments valueForKey:@"_plate"];
  NSArray<NSButton *> *sections = [segments valueForKey:@"_buttons"];
  BOOL (^under)(NSUInteger) = ^BOOL(NSUInteger at) {
    return NSContainsRect(NSInsetRect([segments convertRect:sections[at].bounds fromView:sections[at]], -0.5, -0.5), plate.frame) && NSWidth(plate.frame) > 20;
  };
  BOOL first = under(0);
  segments.chosen = 2;
  BOOL slides = under(2) && [plate.layer animationForKey:@"position"] != nil;
  [plate.layer removeAllAnimations];
  MVHoldStill(YES);
  segments.chosen = 1;
  BOOL still = under(1) && !plate.layer.animationKeys.count;
  MVHoldStill(NO);
  MVCheck(@"segments: the plate under the one chosen slides to the next, and stands there at once with less motion asked for", first && slides && still, [NSString stringWithFormat:@"first %d, slides %d, still %d, %@", first, slides, still, NSStringFromRect(plate.frame)]);
  [window close];
}

/// What is done to an app stands at the end of the row chosen, and goes with the choice to another.
static void checkRowActs(void) {
  MVList *list = [[MVList alloc] initWithFrame:NSMakeRect(20, 20, 200, 90)];
  NSView *acts = [NSView new];
  [acts.widthAnchor constraintEqualToConstant:72].active = [acts.heightAnchor constraintEqualToConstant:24].active = YES;
  [list giveActs:acts];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (NSString *name in @[@"A very long name of an app of a team's own", @"Second"]) {
    MVRow *row = [MVRow new];
    row.key = row.title = name;
    [rows addObject:row];
  }
  list.rows = rows;
  MVOffscreenWindow *window = windowOf(list);
  // as wide as a pane makes it, which its one column follows
  list.frame = NSMakeRect(20, 20, 288, 90);
  NSTableView *table = (NSTableView *)list.documentView;
  BOOL none = !acts.window;
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSUInteger at = 0; at < 2; at++) {
    [table selectRowIndexes:[NSIndexSet indexSetWithIndex:at] byExtendingSelection:NO];
    [window layoutIfNeeded];
    NSRect row = [table rectOfRow:(NSInteger)at], stands = [acts convertRect:acts.bounds toView:table];
    MVRowCell *cell = [table viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES];
    NSRect words = [cell.title convertRect:cell.title.bounds toView:table];
    if (!acts.window || !NSContainsRect(NSInsetRect(row, -1, -1), stands) || NSMaxX(words) > NSMinX(stands)) [wrong addObject:[NSString stringWithFormat:@"row %@, acts %@, words %@", NSStringFromRect(row), NSStringFromRect(stands), NSStringFromRect(words)]];
  }
  [table deselectAll:nil];
  MVCheck(@"lists: what is done to a row stands at its end while it is chosen, past its words, and nowhere with none", none && !wrong.count && !acts.window, [wrong componentsJoinedByString:@"; "]);
  [window close];
}

/// The row chosen in either sidebar is drawn by its row alone, in light and dark, with the keyboard there and without: in
/// the light look AppKit laid a selection of its own over it, white words on the Mac's lighter blue.
static void checkChosen(void) {
  NSMutableArray<NSString *> *over = [NSMutableArray array];
  NSUInteger seen = 0;
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    MVList *list = [[MVList alloc] initWithFrame:NSMakeRect(0, 0, 240, 120)];
    [list useSidebarStyle];
    MVRow *help = [MVRow new];
    help.key = help.title = @"Help";
    list.rows = @[help];
    MVOffscreenWindow *window = windowOf(list);
    MVNetworkPane *pane = [MVNetworkPane new];
    [pane openWindow:YES];
    [pane.home setContentSize:NSMakeSize(1280, 700)];
    [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5)])];
    for (NSTableView *table in @[(NSTableView *)list.documentView, ((MVNetworkSources *)[pane valueForKey:@"_sources"]).tableView]) {
      table.window.appearance = [NSAppearance appearanceNamed:look];
      [table selectRowIndexes:[NSIndexSet indexSetWithIndex:0] byExtendingSelection:NO];
      NSTableRowView *row = [table rowViewAtRow:0 makeIfNecessary:YES];
      for (NSNumber *keyed in @[@NO, @YES]) {
        row.emphasized = keyed.boolValue;
        row.needsLayout = YES;
        MVPump(0.05);
        seen += row.selected;
        for (NSView *view in row.subviews)
          if ([view isKindOfClass:NSVisualEffectView.class]) [over addObject:[NSString stringWithFormat:@"%@, %@%@", table.identifier ?: @"hub", look, keyed.boolValue ? @", keyed" : @""]];
      }
    }
    [pane leaveHome];
    [window orderOut:nil];
  }
  MVCheck(@"lists: the row chosen in a sidebar is drawn by its row alone, in light and dark", seen == 8 && !over.count, [NSString stringWithFormat:@"%lu seen; the system's own over %@", (unsigned long)seen, [over componentsJoinedByString:@"; "]]);
}

/// What a pane says with nothing to list stands in the middle of its room, a little over it, whatever else the pane holds.
static void checkMiddle(void) {
  MVNetworkSide *side = [[MVNetworkSide alloc] initWithFrame:NSMakeRect(0, 0, 288, 700)];
  MVOffscreenWindow *window = windowOf(side);
  [window setContentSize:NSMakeSize(288, 700)];
  side.frame = NSMakeRect(0, 0, 288, 700);
  [window layoutIfNeeded];
  NSView *none = [side valueForKey:@"_none"];
  double middle = NSMidY([none convertRect:none.bounds toView:side]) / 700;
  if (!side.isFlipped) middle = 1 - middle;
  MVCheck(@"empty: what the Network pane says with no request stands in the middle of its room", MVStands(none, side) && middle > 0.33 && middle < 0.55, [NSString stringWithFormat:@"%.2f of the way down", middle]);
  [window orderOut:nil];
}

void MVCheckFinish(void) {
  checkMiddle();
  checkChosen();
  checkRowActs();
  checkPointer();
  checkPlate();
  checkOwnBar();
  checkShadows();
  checkKeyLetGo();
  checkDisabled();
  checkLines();
}
