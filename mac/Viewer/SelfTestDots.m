// A list's dots for a person who asks for more than colour: each by its own mark, drawn anew as the setting changes,
// and no row kept from before given back in its old shape.
#import "List.h"
#import "SelfTest.h"
#import "Style.h"

/// The dot of a row's cell: the small mark at its end, apart from the row's symbol.
static MVInk *_Nullable dotIn(NSView *view) {
  if ([view isKindOfClass:MVInk.class] && ((MVInk *)view).size < 15) return (MVInk *)view;
  for (NSView *child in view.subviews) {
    MVInk *dot = dotIn(child);
    if (dot) return dot;
  }
  return nil;
}

static void settingChanged(int on) {
  MVTestWithoutColor(on);
  [NSWorkspace.sharedWorkspace.notificationCenter postNotificationName:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification object:NSWorkspace.sharedWorkspace];
}

void MVCheckDots(void) {
  settingChanged(0);
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 300, 200) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVList *list = [[MVList alloc] initWithFrame:NSMakeRect(0, 0, 300, 200)];
  window.contentView = list;
  MVRow *row = [MVRow new];
  row.title = @"Test Sim";
  row.detail = @"iPhone 17 Pro";
  row.symbol = @"iphone";
  row.dot = MVGreen();
  row.dotShape = @"play.circle.fill";
  row.key = @"sim";
  list.rows = @[row];
  [window display];
  NSTableView *table = list.documentView;
  CGFloat before = dotIn([table viewAtColumn:0 row:0 makeIfNecessary:YES]).size;
  // the same row: nothing it says changed, only how a person asked to see it
  settingChanged(1);
  [window display];
  CGFloat after = dotIn([table viewAtColumn:0 row:0 makeIfNecessary:YES]).size;
  settingChanged(-1);
  [window close];
  MVCheck(@"list: a person who asks for more than colour gets each dot's own mark as the setting changes, its row unchanged", before == 8 && after == 12, [NSString stringWithFormat:@"%.0f, then %.0f", before, after]);
}
