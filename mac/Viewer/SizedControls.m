// Controls that count their size from their words. AppKit lays one out to measure it, 0.7 ms a box and 3 a pop-up, each
// time it is asked.
#import "Place.h"

/// A box: its words, and what stands around them, which AppKit says once of all the boxes of one size.
@interface MVBox : NSButton
@end

@implementation MVBox

- (NSSize)intrinsicContentSize {
  static NSMutableDictionary<NSString *, NSValue *> *around;
  around = around ?: [NSMutableDictionary dictionary];
  // as it is dressed: a scope of Figma's has its name in one look and what it is for in another
  CGFloat words = ceil(self.attributedTitle.size.width);
  NSString *kind = [NSString stringWithFormat:@"%lu %g", (unsigned long)self.controlSize, self.font.pointSize];
  NSSize rest = around[kind].sizeValue;
  if (rest.height <= 0) {
    rest = super.intrinsicContentSize;
    rest.width -= words;
    around[kind] = @(rest);
  }
  return NSMakeSize(words + rest.width, rest.height);
}

@end

NSButton *MVCheckbox(NSString *title, id target, SEL action) {
  NSButton *box = [MVBox new];
  [box setButtonType:NSButtonTypeSwitch];
  // what checkboxWithTitle: sets, but its frame
  box.bezelStyle = NSBezelStyleRegularSquare;
  box.lineBreakMode = NSLineBreakByTruncatingTail;
  box.title = title;
  box.target = target;
  box.action = action;
  return box;
}

/// What a pop-up of one title has around it, how wide that title is, and where its words stand.
static NSSize gChrome;
static CGFloat gSample, gBase;

@implementation MVTitlesPopUp {
  NSSize _size;
}

- (void)setTitles:(NSArray<NSString *> *)titles {
  _titles = [titles copy];
  [self invalidateIntrinsicContentSize];
}

- (void)invalidateIntrinsicContentSize {
  _size = NSZeroSize;
  [super invalidateIntrinsicContentSize];
}

- (NSSize)intrinsicContentSize {
  if (_size.width > 0) return _size;
  // measured once, on one of its own
  NSDictionary *font = @{NSFontAttributeName: self.font ?: [NSFont systemFontOfSize:NSFont.systemFontSize]};
  if (gChrome.height <= 0) {
    // a title only measured, never shown
    NSString *title = @"Android 16";
    NSPopUpButton *one = [NSPopUpButton new];
    [one addItemWithTitle:title];
    gSample = ceil([title sizeWithAttributes:font].width);
    gChrome = one.intrinsicContentSize;
    gBase = one.firstBaselineOffsetFromTop;
  }
  CGFloat widest = 0;
  for (NSString *title in _titles ?: [self.itemArray valueForKey:@"title"]) widest = MAX(widest, ceil([title sizeWithAttributes:font].width));
  // a point to spare, as a title measured a hair short is cut
  _size = NSMakeSize(gChrome.width - gSample + widest + 1, gChrome.height);
  return _size;
}

- (CGFloat)firstBaselineOffsetFromTop {
  return self.intrinsicContentSize.height > 0 ? gBase : 0;
}

@end
