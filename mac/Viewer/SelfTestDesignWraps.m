// Where a row of the Design pane's list stands as the Inspector's edge moves under it, as the window server has it.
#import "DesignPane.h"
#import "Figma.h"
#import "List.h"
#import "Poke.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// The picture `MVWriteWindowPart` writes, Snapshot.m's, for the caller to let go.
CGImageRef _Nullable MVWindowImageCreate(NSWindow *window, NSRect part) CF_RETURNS_RETAINED;

/// How far from its row's middle the mark of row `at` stands, as the window server has the window: the middle of what in
/// the mark's column is not the row's ground, NAN where nothing is.
static double markOff(NSWindow *window, NSTableView *table, NSInteger at) {
  NSView *cell = [table viewAtColumn:0 row:at makeIfNecessary:NO];
  NSRect row = [table convertRect:[table rectOfRow:at] toView:nil];
  NSRect column = [cell convertRect:NSMakeRect([[cell valueForKey:@"indent"] doubleValue], 0, 18, 1) toView:nil];
  CGImageRef image = cell ? MVWindowImageCreate(window, NSMakeRect(NSMinX(column), NSMinY(row), 18, NSHeight(row))) : NULL;
  if (!image) return NAN;
  size_t wide = CGImageGetWidth(image), high = CGImageGetHeight(image);
  NSMutableData *pixels = [NSMutableData dataWithLength:wide * high * 4];
  uint8_t *px = pixels.mutableBytes;
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef drawn = CGBitmapContextCreate(px, wide, high, 8, wide * 4, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
  CGContextDrawImage(drawn, CGRectMake(0, 0, wide, high), image);
  CGContextRelease(drawn);
  CGColorSpaceRelease(space);
  CGImageRelease(image);
  // the ground beside the mark, at the row's middle; the rows' edges, where the chosen row's fill ends, left out
  double scale = (double)high / NSHeight(row);
  const uint8_t *ground = px + ((high / 2) * wide + 1) * 4;
  long first = -1, last = -1;
  for (size_t y = (size_t)(3 * scale); y + 3 * scale < high; y++)
    for (size_t x = 0; x < wide; x++) {
      const uint8_t *p = px + (y * wide + x) * 4;
      if (MAX(MAX(abs(p[0] - ground[0]), abs(p[1] - ground[1])), abs(p[2] - ground[2])) < 48) continue;
      if (first < 0) first = (long)y;
      last = (long)y;
      break;
    }
  return first < 0 ? NAN : (first + last + 1) / 2.0 / scale - NSHeight(row) / 2;
}

/// Where row `at` stands as the list has it now: its height, the width its words wrap at, and the Inspector's width.
static NSString *rowNow(MVWindow *window, NSTableView *table, MVRow *row, NSInteger at) {
  return [NSString stringWithFormat:@"row %.0f high, wrapping at %.0f, Inspector %.0f", NSHeight([table frameOfCellAtColumn:0 row:at]), MVWrapWidth(table, row), NSWidth(window.inspectorInWindow)];
}

/// Whether row `at` stands whole at its row's middle now, its mark and its cell; `said` takes what it was found as.
static BOOL atMiddle(MVWindow *window, NSTableView *table, MVRow *row, NSInteger at, NSMutableArray<NSString *> *said) {
  [window.nsWindow layoutIfNeeded];
  [window.nsWindow displayIfNeeded];
  [CATransaction flush];
  MVPump(0.05);
  NSView *cell = [table viewAtColumn:0 row:at makeIfNecessary:NO];
  NSRect place = [table frameOfCellAtColumn:0 row:at], framed = [table convertRect:cell.bounds fromView:cell];
  double off = cell ? markOff(window.nsWindow, table, at) : NAN;
  [said addObject:[NSString stringWithFormat:@"%@: mark %.1f pt from the row's middle, cell %.0f high from %.0f where the row has %.0f from %.0f, drawn wrapping at %.0f", rowNow(window, table, row, at), off, NSHeight(framed), NSMinY(framed), NSHeight(place), NSMinY(place), [[cell valueForKey:@"wrapWide"] doubleValue]]];
  return cell && fabs(off) < 1.5 && fabs(NSMinY(framed) - NSMinY(place)) < 0.5 && fabs(NSHeight(framed) - NSHeight(place)) < 0.5;
}

/// A row whose words take another height as the Inspector's width changes under it stands at its row's middle: in the
/// sweep, Turkish "Sign up", 225 points of words, had its mark and words 7 points above its row's middle in each picture,
/// the Inspector made 326 points wide under it by the Turkish tabs, and English never. Here the Inspector's edge is drawn
/// to 400 points, as a person drags it, with the row chosen, and back: its cell, made anew as the column widened, took the
/// row's new height while the row stood at the old, and the row's resize carried it by the difference, 7 points either way.
void MVCheckDesignWraps(void) {
  MVTestTurkish(YES);
  MVWindow *window = MVDesignWindow(NSAppearanceNameDarkAqua, NSMakeSize(1240, 820));
  MVDesignPane *pane = window.inspector.design;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [MVFigma.shared heard:@{@"saved": @YES,
                          @"cache": @{}}];
  [pane show:MVDesignSaid(0, MVDesignPicture())];
  MVPumpUntil(2, ^BOOL {
    return window.designShow.picture.contents != nil;
  });
  [window.nsWindow displayIfNeeded];
  NSUInteger found = [pane.rows indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger i, __unused BOOL *stop) {
    return [row.key isEqual:@"1"];
  }];
  MVList *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.documentView;
  NSView *in = window.inspector;
  while (in && ![in isKindOfClass:NSSplitView.class]) in = in.superview;
  NSSplitView *split = (NSSplitView *)in;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL whole = found != NSNotFound && split;
  if (whole) {
    MVRow *row = pane.rows[found];
    NSInteger at = (NSInteger)found;
    MVChooseRowForSetUp(list, row.title);
    MVPump(0.3);
    double was = MVWrapWidth(table, row), from = NSWidth(window.inspectorInWindow);
    whole = atMiddle(window, table, row, at, said);
    [split setPosition:NSWidth(split.bounds) - 400 ofDividerAtIndex:(NSInteger)split.arrangedSubviews.count - 2];
    MVPump(0.3);
    whole = atMiddle(window, table, row, at, said) && MVWrapWidth(table, row) > was + 0.5 && whole;
    [split setPosition:NSWidth(split.bounds) - from ofDividerAtIndex:(NSInteger)split.arrangedSubviews.count - 2];
    MVPump(0.3);
    whole = atMiddle(window, table, row, at, said) && fabs(MVWrapWidth(table, row) - was) < 0.5 && whole;
  } else [said addObject:found == NSNotFound ? @"no row 1" : @"no split"];
  MVCheck(@"design: a row whose words wrap anew as the Inspector's edge is dragged wider and back is drawn at its row's middle, in Turkish", whole, [said componentsJoinedByString:@"; then "]);
  [window.nsWindow orderOut:nil];
  MVTestTurkish(NO);
}
