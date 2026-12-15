// A row's first click in a window of an app not in front: it chose the row on the row's words and not beside them, as
// the empty part of a row took no first click, nor did an app's icon. Now anywhere on a row chooses it, in the Apps list
// and in the hub's device list alike, and its menu, its tooltip and what VoiceOver finds on its words are as they were.
#import "AppsPane.h"
#import "List.h"
#import "Present.h"
#import "SelfTest.h"
#import "Words.h"

/// The cell of row `at`, as the list shows it.
static MVRowCell *cellOf(MVList *list, NSUInteger at) {
  [list.window layoutIfNeeded];
  [list.window displayIfNeeded];
  return [(NSTableView *)list.documentView viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES];
}

/// A point of the row beside its words, in the window: clear of them, and of what stands at the row's end.
static NSPoint beside(MVRowCell *cell) {
  NSRect words = [cell.title convertRect:cell.title.bounds toView:cell];
  return [cell convertPoint:NSMakePoint(NSMaxX(words) + 12, NSMidY(words)) toView:nil];
}

static NSView *under(NSWindow *window, NSPoint at) {
  return [window.contentView.superview hitTest:at];
}

/// A real first click at `at`, the window posed as key around it as the device suites click: what was under the
/// pointer, and whether the row came to be chosen.
static NSString *firstClick(NSWindow *window, NSPoint at, BOOL (^chosen)(void)) {
  NSString *hit = NSStringFromClass([under(window, at) class]);
  id<MVKeptBehind> kept = [window conformsToProtocol:@protocol(MVKeptBehind)] ? (id<MVKeptBehind>)window : nil;
  BOOL pose = kept && !kept.poses;
  kept.poses = YES;
  MVRealClick(window, at);
  MVPumpUntil(1, chosen);
  if (pose) kept.poses = NO;
  return [NSString stringWithFormat:@"under the pointer %@, chosen %d", hit, chosen()];
}

/// The menu a right click at `at` brings, found as AppKit finds it: the view under the pointer, then each the event goes
/// on to.
static NSMenu *menuAt(NSWindow *window, NSPoint at) {
  NSEvent *right = [NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:at modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  for (NSResponder *r = under(window, at); r; r = r.nextResponder) {
    NSMenu *menu = [r isKindOfClass:NSView.class] ? [(NSView *)r menuForEvent:right] : nil;
    if (menu) return menu;
  }
  return nil;
}

/// The tooltip AppKit shows over `at`: each view's stands over its own bounds, whatever answers a click there, and the
/// innermost that has one is shown.
static NSString *tipIn(NSView *view, NSPoint at) {
  if (view.isHidden || !NSPointInRect([view convertPoint:at fromView:nil], view.bounds)) return nil;
  for (NSView *inside in view.subviews.reverseObjectEnumerator) {
    NSString *tip = tipIn(inside, at);
    if (tip) return tip;
  }
  return view.toolTip.length ? view.toolTip : nil;
}

static NSString *tipAt(NSWindow *window, NSPoint at) {
  return tipIn(window.contentView, at);
}

/// What VoiceOver finds under the pointer at `at`, as it asks the window; and whether that is of the row `cell` stands in.
static id heard(NSWindow *window, NSPoint at) {
  return [window accessibilityHitTest:[window convertPointToScreen:at]];
}

/// Something of the row under the pointer: a view in the row, or the element the table gives for its cell there, which
/// answers to no frame. Neither nothing, nor the table, its scroll view or the window.
static BOOL ofRow(id found, MVRowCell *cell) {
  NSScrollView *scroll = [cell enclosingScrollView];
  if (!found || found == cell.window || found == cell.window.contentView || found == scroll || found == scroll.documentView) return NO;
  return [found isKindOfClass:NSView.class] ? [(NSView *)found isDescendantOf:cell.superview] : YES;
}

static NSImageView *iconIn(NSView *view) {
  if ([view isKindOfClass:NSImageView.class]) return (NSImageView *)view;
  for (NSView *inside in view.subviews) {
    NSImageView *found = iconIn(inside);
    if (found) return found;
  }
  return nil;
}

static void checkApps(MVWindow *window) {
  [window showPane:MVPaneApps];
  NSString *icon = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-row-icon-%d.png", getpid()]];
  NSBitmapImageRep *dot = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:8 pixelsHigh:8 bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
  [[dot representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:icon atomically:YES];
  ((NSSearchField *)[window.inspector.apps valueForKey:@"_filter"]).stringValue = @"";
  [window.inspector showApps:@{@"apps": @[@{@"id": @"com.apple.NanoWatch", @"name": @"Watch"}, @{@"id": @"dev.pictured", @"name": @"Pictured", @"icon": icon}]}];
  MVList *list = [window.inspector.apps valueForKey:@"_apps"];
  NSTableView *table = (NSTableView *)list.documentView;
  NSUInteger watch = [[list.rows valueForKey:@"key"] indexOfObject:@"com.apple.NanoWatch"], pictured = [[list.rows valueForKey:@"key"] indexOfObject:@"dev.pictured"];
  MVRowCell *cell = cellOf(list, watch);
  NSPoint off = beside(cell);
  NSWindow *nsWindow = window.nsWindow;
  [table deselectAll:nil];
  NSString *besideSaid = firstClick(nsWindow, off, ^BOOL {
    return [list.selected.key isEqual:@"com.apple.NanoWatch"];
  });
  [table deselectAll:nil];
  NSString *endSaid = firstClick(nsWindow, [cell convertPoint:NSMakePoint(NSMaxX(cell.bounds) - 3, NSMidY(cell.bounds)) toView:nil], ^BOOL {
    return [list.selected.key isEqual:@"com.apple.NanoWatch"];
  });
  [table deselectAll:nil];
  NSImageView *picture = iconIn(cellOf(list, pictured));
  NSString *iconSaid = picture ? firstClick(nsWindow, [picture convertPoint:NSMakePoint(NSMidX(picture.bounds), NSMidY(picture.bounds)) toView:nil], ^BOOL {
    return [list.selected.key isEqual:@"dev.pictured"];
  })
                               : @"no icon";
  [NSFileManager.defaultManager removeItemAtPath:icon error:nil];
  if (!MVMayClick()) {
    MVSkip(@"rows: a first click beside an app's words, in a window of an app not in front, chooses its row as one on its words does", MVClicksRefusedWhy);
    MVSkip(@"rows: and so does a first click at the row's end", MVClicksRefusedWhy);
    MVSkip(@"rows: and so does a first click on an app's icon", MVClicksRefusedWhy);
  } else {
    MVCheck(@"rows: a first click beside an app's words, in a window of an app not in front, chooses its row as one on its words does", [besideSaid hasSuffix:@"chosen 1"], besideSaid);
    MVCheck(@"rows: and so does a first click at the row's end", [endSaid hasSuffix:@"chosen 1"], endSaid);
    MVCheck(@"rows: and so does a first click on an app's icon", [iconSaid hasSuffix:@"chosen 1"], iconSaid);
  }
  // under the pointer VoiceOver finds the words on the words, and the row, or a part of it, beside them
  cell = cellOf(list, watch);
  NSPoint words = [cell.title convertPoint:NSMakePoint(NSMidX(cell.title.bounds), NSMidY(cell.title.bounds)) toView:nil];
  id onWords = heard(nsWindow, words), besideWords = heard(nsWindow, beside(cell));
  // AppKit's stand-in for a table's cell answers to no value or label: asked of it, they threw
  BOOL theWords = onWords == cell.title || ([onWords respondsToSelector:@selector(accessibilityValue)] && [[onWords accessibilityValue] isEqual:@"Watch"]) || ([onWords respondsToSelector:@selector(accessibilityLabel)] && [[onWords accessibilityLabel] isEqual:@"Watch"]);
  MVCheck(@"rows: what VoiceOver finds under the pointer is a row's words on them, and of the row beside them", theWords && ofRow(besideWords, cell), [NSString stringWithFormat:@"%@ | %@", [onWords class], [besideWords class]]);
  // a right click beside the words: the list's own menu, for that row
  NSMenu *menu = menuAt(nsWindow, beside(cell));
  MVCheck(@"rows: a right click beside a row's words brings the list's menu for that row", menu && menu == list.rowMenu && [list.clickedKey isEqual:@"com.apple.NanoWatch"], [NSString stringWithFormat:@"%@, row %@", menu.itemArray.firstObject.title, list.clickedKey]);
}

static void checkHub(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[@{@"id": @"up", @"kind": @"simulator", @"state": @"running", @"name": @"up", @"platform": @"ios"}],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  MVList *list = [hub valueForKey:@"_list"];
  NSUInteger at = [[list.rows valueForKey:@"title"] indexOfObject:@"up"];
  if (at == NSNotFound) return MVCheck(@"rows: a first click beside a device's name in the hub's list chooses it", NO, [[list.rows valueForKey:@"title"] componentsJoinedByString:@"|"]);
  MVRowCell *cell = cellOf(list, at);
  NSPoint off = beside(cell), words = [cell.title convertPoint:NSMakePoint(NSMidX(cell.title.bounds), NSMidY(cell.title.bounds)) toView:nil];
  // the row's tooltip over its words and beside them
  NSString *onWords = tipAt(list.window, words), *besideWords = tipAt(list.window, off);
  MVCheck(@"rows: the tooltip over a row, on its words and beside them, is the row's", cell.toolTip.length && [onWords isEqual:cell.toolTip] && [besideWords isEqual:cell.toolTip], [NSString stringWithFormat:@"%@ | %@ | the row's %@", onWords, besideWords, cell.toolTip]);
  NSString *said = firstClick(list.window, off, ^BOOL {
    return [list.selected.title isEqual:@"up"];
  });
  if (!MVMayClick()) MVSkip(@"rows: a first click beside a device's name in the hub's list chooses it", MVClicksRefusedWhy);
  else MVCheck(@"rows: a first click beside a device's name in the hub's list chooses it", [said hasSuffix:@"chosen 1"], said);
}

void MVCheckRowFirstClick(MVWindow *window) {
  checkApps(window);
  checkHub();
}
