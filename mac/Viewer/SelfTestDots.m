// What a list draws anew: its dots for a person who asks for more than colour, each by its own mark as the setting
// changes, no row kept from before given back in its old shape; its rows told again; and the colours they are drawn in.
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

static CGFloat redOf(NSColor *color) {
  return [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace].redComponent;
}

/// Made anew at each call, no two colours were equal: a cell told the same row again was drawn again, and a list's rows
/// were compared by how each colour is drawn.
static void checkKeptColors(void) {
  NSColor *(*const all[])(void) = {MVInkColor, MVQuietColor, MVAccent, MVGreen, MVOrange, MVRed, MVMarkAmber, MVAgent, MVPageColor, MVGroupColor, MVGroundColor, MVSurface, MVSurfaceFill, MVCardEdge, MVFill, MVFillFrom, MVFillTo};
  NSMutableArray<NSString *> *anew = [NSMutableArray array];
  for (size_t i = 0; i < sizeof all / sizeof *all; i++)
    if (all[i]() != all[i]()) [anew addObject:@(i).stringValue];
  for (NSInteger at = -1; at < 7; at++) {
    if (MVHue(at) != MVHue(at)) [anew addObject:[NSString stringWithFormat:@"hue %ld", (long)at]];
    if (MVHueTile(at) != MVHueTile(at)) [anew addObject:[NSString stringWithFormat:@"tile %ld", (long)at]];
  }
  MVCheck(@"palette: a colour asked for again is the one it was", !anew.count, [NSString stringWithFormat:@"made anew: %@", [anew componentsJoinedByString:@", "]]);
  MVTestStrongContrast(0);
  CGFloat plain = redOf(MVQuietColor()), ink = redOf(MVInkColor());
  MVTestStrongContrast(1);
  CGFloat strong = redOf(MVQuietColor());
  MVTestStrongContrast(0);
  CGFloat again = redOf(MVQuietColor());
  MVTestStrongContrast(-1);
  MVCheck(@"palette: a colour kept from before is not given to a person who asks for more contrast, nor the stronger one after", plain != ink && strong == ink && again == plain, [NSString stringWithFormat:@"quiet %.3f, ink %.3f, with more contrast %.3f, without again %.3f", plain, ink, strong, again]);
}

void MVCheckDots(void) {
  checkKeptColors();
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
