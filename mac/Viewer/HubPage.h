// What a page of the hub is made of: its title over one sentence, its parts under their headings, and rows with a line
// between. All of it stands on the page's own ground, with no box around it and no colour behind a symbol.
#import "Style.h"
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Between two parts of a page.
extern const double MVPageApart;
/// Where a row's words begin beside its mark, which the line under it starts at too.
extern const double MVPageWords;

/// A page's title, and what it is for in a sentence no wider than reads well.
NSView *MVPageHead(NSString *title, NSString *sentence);
/// A part of a page under its heading.
NSStackView *MVPageSection(NSString *title, NSArray<NSView *> *views);
/// Rows one under another with a line between each two, which begins at `from`.
NSStackView *MVPageRows(NSArray<NSView *> *rows, double from);
/// The same, in place of what `column` held.
void MVFillPageRows(NSStackView *column, NSArray<NSView *> *rows, double from);
/// A row with a plain mark on the line of its `title`, which stands somewhere in `words`; nil for a row of words alone.
NSView *MVMarkedRow(NSView *_Nullable mark, NSTextField *title, NSView *words);
/// A row's symbol, in the quiet ink of a page.
NSView *MVPageMark(NSString *symbol);
/// What a part of a page does, from its left edge.
NSStackView *MVPageButtons(NSArray<NSView *> *buttons);
/// A word, and beside it what it means.
NSView *MVPairRow(NSString *word, NSString *meaning);
/// A form's row: what is asked at its left, and at its right the controls that answer it, each as wide as it is.
NSView *MVFormRow(NSString *asks, NSArray<NSView *> *controls);
/// A form's rows in one group, a line between each two.
NSView *MVFormBox(NSArray<NSView *> *rows);
/// The row a person was brought to stands on the accent a moment, as where it stands is not where they looked.
void MVPointOut(NSView *row);

NS_ASSUME_NONNULL_END
