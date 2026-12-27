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

/// A list that keeps which rows it was asked a cell for.
@interface MVCountedList : MVList
@property(nonatomic, readonly) NSMutableIndexSet *asked;
@end

@implementation MVCountedList

- (NSView *)tableView:(NSTableView *)table viewForTableColumn:(NSTableColumn *)column row:(NSInteger)at {
  if (!_asked) _asked = [NSMutableIndexSet indexSet];
  [_asked addIndex:(NSUInteger)at];
  return [super tableView:table viewForTableColumn:column row:at];
}

@end

static NSArray<MVRow *> *sixtyRows(NSString *detail) {
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (NSInteger i = 0; i < 60; i++) {
    MVRow *row = [MVRow new];
    row.key = row.title = [NSString stringWithFormat:@"Row %ld", (long)i];
    row.detail = detail;
    [rows addObject:row];
  }
  return rows;
}

static NSString *detailAt(NSTableView *table, NSInteger row) {
  return ((MVRowCell *)[table viewAtColumn:0 row:row makeIfNecessary:NO]).subtitle.stringValue ?: @"no cell";
}

/// A replay that failed near the top of a long flow made each row at its end anew, and then left them for the step.
static void checkToldShowing(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 300, 300) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVCountedList *list = [[MVCountedList alloc] initWithFrame:NSMakeRect(0, 0, 300, 300)];
  window.contentView = list;
  NSTableView *table = list.documentView;
  list.rows = sixtyRows(@"Recorded");
  [list scrollToEnd];
  [window display];
  BOOL atEnd = [table rowsInRect:table.visibleRect].location > 40;
  [list.asked removeAllIndexes];
  [list setRows:sixtyRows(@"Not run") showing:4];
  [window display];
  NSUInteger left = [list.asked countOfIndexesInRange:NSMakeRange(40, 20)];
  MVCheck(@"list: told again with a row to show, it makes that row's part and none of the rows it leaves", atEnd && !left && NSLocationInRange(4, [table rowsInRect:table.visibleRect]) && [detailAt(table, 4) isEqual:@"Not run"], [NSString stringWithFormat:@"at its end %d, %lu left ones made, row 4 says %@", atEnd, (unsigned long)left, detailAt(table, 4)]);
  // rows in sight already are the ones drawn anew, and those left say what they now are once a person is back at them
  [list setRows:sixtyRows(@"Passed") showing:5];
  [window display];
  NSString *here = detailAt(table, 5);
  [list scrollToEnd];
  [window display];
  MVCheck(@"list: a row it did not have to move for is drawn as it now is, and so is one come back to", [here isEqual:@"Passed"] && [detailAt(table, 59) isEqual:@"Passed"], [NSString stringWithFormat:@"%@, and at the end %@", here, detailAt(table, 59)]);
  // other rows than before, the same way
  [list setRows:[sixtyRows(@"Other") subarrayWithRange:NSMakeRange(0, 30)] showing:2];
  [window display];
  MVCheck(@"list: rows that are others than before show the one asked for too", table.numberOfRows == 30 && [detailAt(table, 2) isEqual:@"Other"] && NSLocationInRange(2, [table rowsInRect:table.visibleRect]), detailAt(table, 2));
  [window close];
}

void MVCheckDots(void) {
  checkToldShowing();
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
