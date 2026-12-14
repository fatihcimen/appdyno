// The Push form's fields whose words run to lines, Body and Data: each grows with its lines, as many as a few, then
// scrolls, and its plate grows with it. Return begins a line there, which the pane says to the field editor.
#import "Choices.h"
#import "PushPane.h"
#import "Words.h"

/// The most lines a field shows before it scrolls; the least a plate stands, as a field of one line's does, and what it
/// keeps around its field.
static const double kMostLines = 6, kPlateLeast = 30, kPlateAround = 12;

@implementation MVLinesField

/// As tall as its words at its width, while they are typed too: the cell has them only once editing ends.
- (NSSize)intrinsicContentSize {
  CGFloat wide = NSWidth(self.bounds);
  if (wide <= 0) return super.intrinsicContentSize;
  NSTextFieldCell *measure = [self.cell copy];
  if (self.currentEditor) measure.stringValue = self.currentEditor.string;
  CGFloat high = [measure cellSizeForBounds:NSMakeRect(0, 0, wide, CGFLOAT_MAX)].height;
  CGFloat line = ceil(self.font.ascender - self.font.descender + self.font.leading);
  return NSMakeSize(NSViewNoIntrinsicMetric, ceil(MIN(high, line * kMostLines)));
}

/// Its words at the size a person chose for the panes' text, as a body's and data's lines are read and written.
- (void)sizeChosen:(nullable NSNotification *)note {
  self.font = MVPaneFont(NSFont.systemFontSize, NSFontWeightRegular);
  [self invalidateIntrinsicContentSize];
}

- (void)textDidChange:(NSNotification *)note {
  [super textDidChange:note];
  [self invalidateIntrinsicContentSize];
}

- (void)setStringValue:(NSString *)value {
  [super setStringValue:value];
  [self invalidateIntrinsicContentSize];
}

/// Its words wrap anew at another width.
- (void)setFrameSize:(NSSize)size {
  BOOL other = size.width != NSWidth(self.frame);
  [super setFrameSize:size];
  if (other) [self invalidateIntrinsicContentSize];
}

@end

MVLinesField *MVLinesFieldNamed(NSString *name, NSString *placeholder, NSString *label, id<NSTextFieldDelegate> delegate) {
  MVLinesField *field = [MVLinesField textFieldWithString:@""];
  field.identifier = name;
  field.placeholderString = MVWord(placeholder);
  field.accessibilityLabel = MVWord(label);
  field.toolTip = MVWord(@"Return begins a new line; ⌘Return sends");
  field.usesSingleLineMode = NO;
  field.cell.wraps = YES;
  field.cell.scrollable = NO;
  field.lineBreakMode = NSLineBreakByWordWrapping;
  field.delegate = delegate;
  [field sizeChosen:nil];
  [NSNotificationCenter.defaultCenter addObserver:field selector:@selector(sizeChosen:) name:MVPaneFontsChanged object:nil];
  return field;
}

NSView *MVLinesPlate(MVLinesField *field) {
  NSView *plate = MVFieldPlate(field, nil);
  // the plate a field of one line stands on is of one height: this one is as tall as its field's lines
  for (NSLayoutConstraint *fixed in plate.constraints)
    if (fixed.firstItem == plate && fixed.firstAttribute == NSLayoutAttributeHeight && !fixed.secondItem) fixed.active = NO;
  NSLayoutConstraint *least = [plate.heightAnchor constraintEqualToConstant:kPlateLeast];
  least.priority = NSLayoutPriorityDefaultLow;
  [NSLayoutConstraint activateConstraints:@[
    least,
    [plate.heightAnchor constraintGreaterThanOrEqualToConstant:kPlateLeast],
    [plate.heightAnchor constraintGreaterThanOrEqualToAnchor:field.heightAnchor
                                                    constant:kPlateAround],
  ]];
  return plate;
}
