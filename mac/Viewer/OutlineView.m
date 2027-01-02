// The outline's own view, whose rows past the deepest step in no further, and its rows' cell: a symbol, a name and,
// quieter after it, what the row holds.
#import "OutlineView.h"
#import "Label.h"
#import "List.h"
#import "Style.h"

const CGFloat MVOutlineFontSize = 12;
static const CGFloat kSymbol = 16;
/// The deepest a row steps in: a big app's views go thirty deep, which would leave a row no room for its words.
static const NSInteger kDeepest = 8;
/// The room before a row's words that its triangle has.
static const CGFloat kTriangle = 12;

@implementation MVOutlineView
- (void)reloadData {
  self.reloads++;
  [super reloadData];
}

- (CGFloat)pastDeepest:(NSInteger)row {
  return MAX(0, [self levelForRow:row] - kDeepest) * self.indentationPerLevel;
}

- (NSRect)frameOfCellAtColumn:(NSInteger)column row:(NSInteger)row {
  NSRect frame = [super frameOfCellAtColumn:column row:row];
  CGFloat past = [self pastDeepest:row] + (self.plain ? kTriangle : 0);
  frame.origin.x -= past;
  frame.size.width += past;
  return frame;
}

- (NSRect)frameOfOutlineCellAtRow:(NSInteger)row {
  NSRect frame = [super frameOfOutlineCellAtRow:row];
  if (!NSIsEmptyRect(frame)) frame.origin.x -= [self pastDeepest:row];
  return frame;
}
@end

@implementation MVOutlineLine
@end

/// The mark of a row, at the size of its name.
static NSImageSymbolConfiguration *markOf(NSFont *font, BOOL heavy) {
  return [NSImageSymbolConfiguration configurationWithPointSize:font.pointSize weight:heavy ? NSFontWeightSemibold : NSFontWeightRegular];
}

@implementation MVOutlineCell
- (void)setBackgroundStyle:(NSBackgroundStyle)style {
  [super setBackgroundStyle:style];
  self.detail.cell.backgroundStyle = style;
  [self shade];
}

- (void)viewDidMoveToSuperview {
  [super viewDidMoveToSuperview];
  [self shade];
}

- (void)shade {
  NSTableRowView *row = (NSTableRowView *)self.superview;
  BOOL chosen = [row isKindOfClass:NSTableRowView.class] && row.selected;
  // chosen, the name and what is said after it in one ink: the system's dimmed the name under its own detail
  NSColor *strong = chosen && row.emphasized ? NSColor.alternateSelectedControlTextColor : MVInkColor();
  NSColor *ink = chosen ? strong : MVQuietColor();
  self.textField.textColor = strong;
  NSFont *font = self.textField.font, *weighed = [NSFont systemFontOfSize:font.pointSize weight:chosen ? NSFontWeightSemibold : NSFontWeightRegular];
  if (![font isEqual:weighed]) self.textField.font = weighed;
  self.detail.textColor = ink;
  // the quiet colour holds the detail's 4.5:1 and so the symbol's 3:1, where the system's secondary label colour gave 2.5
  self.imageView.contentTintColor = self.tint && !chosen ? self.tint : ink;
  // as heavy as the name for who asked for more contrast: a thin line is paler than its ink where a point is one pixel
  NSImageSymbolConfiguration *mark = markOf(font, chosen && MVStrongContrast());
  if (![self.imageView.symbolConfiguration isEqual:mark]) self.imageView.symbolConfiguration = mark;
}
@end

@interface MVOutlineRowView : NSTableRowView
@end

@implementation MVOutlineRowView
- (void)drawSelectionInRect:(NSRect)dirty {
  MVDrawChosen(self, MVRowInset);
}

- (void)setSelected:(BOOL)selected {
  [super setSelected:selected];
  [self shade];
}

- (void)setEmphasized:(BOOL)emphasized {
  [super setEmphasized:emphasized];
  [self shade];
}

/// A cell keeps a picture of its own: a row that draws its ground took its cells into its one picture, and as AppKit
/// marks each row in sight to be drawn with every row that comes, all of them were drawn again for one.
- (void)didAddSubview:(NSView *)view {
  [super didAddSubview:view];
  view.wantsLayer = YES;
}

/// Not chosen it draws nothing, and has no picture to make and keep.
- (BOOL)wantsUpdateLayer {
  return !self.selected;
}

- (void)updateLayer {
  self.layer.contents = nil;
}

- (void)shade {
  for (NSView *cell in self.subviews)
    if ([cell isKindOfClass:MVOutlineCell.class]) [(MVOutlineCell *)cell shade];
}
@end

NSTableRowView *MVOutlineRowIn(NSTableView *table) {
  NSTableRowView *row = [table makeViewWithIdentifier:@"outlineRowView" owner:nil];
  if (row) return row;
  row = [MVOutlineRowView new];
  row.identifier = @"outlineRowView";
  return row;
}

static NSTextField *lineField(NSColor *color, NSFont *font) {
  NSTextField *field = [MVOutlineLine labelWithString:@""];
  field.font = font;
  field.textColor = color;
  field.lineBreakMode = NSLineBreakByTruncatingTail;
  field.translatesAutoresizingMaskIntoConstraints = NO;
  return field;
}

MVOutlineCell *MVNewOutlineCell(NSFont *font, NSString *identifier) {
  MVOutlineCell *cell = [MVOutlineCell new];
  cell.identifier = identifier;
  NSImageView *mark = [NSImageView new];
  mark.translatesAutoresizingMaskIntoConstraints = NO;
  // the row's words say what it is: heard, the mark was AppKit's name of its symbol
  MVUnheard(mark);
  mark.symbolConfiguration = markOf(font, NO);
  NSTextField *title = lineField(MVInkColor(), font), *detail = lineField(MVQuietColor(), font);
  for (NSView *view in @[mark, title, detail]) [cell addSubview:view];
  cell.imageView = mark;
  cell.textField = title;
  cell.detail = detail;
  // the name keeps its room before what is said after it
  [title setContentCompressionResistancePriority:NSLayoutPriorityDefaultHigh forOrientation:NSLayoutConstraintOrientationHorizontal];
  [detail setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  [NSLayoutConstraint activateConstraints:@[
    [mark.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor],
    [mark.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
    [mark.widthAnchor constraintEqualToConstant:kSymbol * font.pointSize / MVOutlineFontSize],
    [title.leadingAnchor constraintEqualToAnchor:mark.trailingAnchor
                                        constant:4],
    [title.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
    [detail.leadingAnchor constraintEqualToAnchor:title.trailingAnchor
                                         constant:6],
    [detail.firstBaselineAnchor constraintEqualToAnchor:title.firstBaselineAnchor],
    [detail.trailingAnchor constraintLessThanOrEqualToAnchor:cell.trailingAnchor],
  ]];
  return cell;
}
