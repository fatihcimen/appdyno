// Edit › Copy, ⌘C and a row's own Copy for the lists, outlines and grids: the rows chosen, each as its line reads.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// A row's menu of Copy alone, sent to `target`, the list, whatever has the keyboard.
NSMenu *MVCopyMenu(id target);
/// The rows a copy acts on, each as `line` reads it, a line each, to the board, and said to a screen reader.
void MVCopyRows(NSTableView *table, NSString * (^line)(NSInteger row));
/// Whether a menu's item may be chosen: Copy only where a row is there to copy.
BOOL MVCopies(NSMenuItem *item, NSTableView *table);

NS_ASSUME_NONNULL_END
