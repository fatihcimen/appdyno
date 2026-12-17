// Edit › Copy, ⌘C and a row's own Copy for the lists, outlines and grids: the rows chosen, each as its line reads, a line
// each. A row's menu acts on the row it opened on, or on all chosen where it opened on one of them, as Finder's does.
#import "RowCopy.h"
#import "List.h"
#import "Outline.h"
#import "Place.h"
#import "Words.h"

NSMenu *MVCopyMenu(id target) {
  NSMenu *menu = [NSMenu new];
  NSMenuItem *copy = [menu addItemWithTitle:MVWord(@"Copy") action:@selector(copy:) keyEquivalent:@""];
  // the list's own, not what has the keyboard: a search field's words are no row's
  copy.target = target;
  return menu;
}

/// The rows a copy acts on: the one a row's menu opened on where it is not chosen, else the rows chosen.
static NSIndexSet *actedOn(NSTableView *table) {
  NSInteger clicked = table.clickedRow;
  if (clicked >= 0 && ![table.selectedRowIndexes containsIndex:(NSUInteger)clicked]) return [NSIndexSet indexSetWithIndex:(NSUInteger)clicked];
  return table.selectedRowIndexes;
}

/// Said to a screen reader, as no button says it.
void MVCopyRows(NSTableView *table, NSString * (^line)(NSInteger row)) {
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  [actedOn(table) enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    NSString *one = line((NSInteger)at);
    if (one.length) [lines addObject:one];
  }];
  if (!lines.count) return;
  MVCopyText([lines componentsJoinedByString:@"\n"], MVPlaceBoard());
  MVAnnounce(MVWord(@"Copied"));
}

/// A row's name, then what it says after it, as its line shows them.
static NSString *lineOf(NSString *_Nullable title, NSString *_Nullable detail) {
  NSString *name = title ?: @"";
  return detail.length ? [NSString stringWithFormat:@"%@  %@", name, detail] : name;
}

BOOL MVCopies(NSMenuItem *item, NSTableView *table) {
  return item.action != @selector(copy:) || actedOn(table).count > 0;
}

/// Copy dimmed where no row is chosen, as the menu asks each item.
@interface MVList (Copy) <NSMenuItemValidation>
@end

@interface MVOutline (Copy) <NSMenuItemValidation>
@end

@implementation MVList (Copy)
- (void)copy:(id)sender {
  MVCopyRows(_table, ^NSString *(NSInteger row) {
    MVRow *one = (NSUInteger)row < self.rows.count ? self.rows[(NSUInteger)row] : nil;
    return lineOf(one.title, one.detail);
  });
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  return MVCopies(item, _table);
}
@end

@implementation MVOutline (Copy)
/// Its rows are its own to copy where its menu is the Copy made for it: a pane that copies them its own way, as Activity
/// its runs and calls, makes its own menu, and Edit › Copy and ⌘C go on to that pane.
- (BOOL)respondsToSelector:(SEL)selector {
  if (selector == @selector(copy:) && self.outlineView.menu.itemArray.firstObject.target != self) return NO;
  return [super respondsToSelector:selector];
}

- (void)copy:(id)sender {
  NSOutlineView *outline = self.outlineView;
  MVCopyRows(outline, ^NSString *(NSInteger row) {
    MVOutlineRow *one = [outline itemAtRow:row];
    return lineOf(one.title, one.detail);
  });
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  return MVCopies(item, self.outlineView);
}
@end

void MVCopyText(NSString *text, NSPasteboard *board) {
  [board clearContents];
  [board setString:text forType:NSPasteboardTypeString];
}
