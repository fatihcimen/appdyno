// The label every word on a pane passes through: in the Mac's language, as tall as its lines, and never vibrant.
#import "Label.h"
#import "Words.h"

@implementation MVLabel {
  /// As wide as its words asked at `widest`, as last measured there.
  CGFloat _wide;
}

- (BOOL)allowsVibrancy {
  return NO;
}

/// The window's own words are put in the Mac's language here, where every word on a pane passes; content never is.
- (void)setStringValue:(NSString *)value {
  [super setStringValue:self.content ? value : MVWord(value)];
  [self measureAgain];
}

- (void)setFont:(NSFont *)font {
  [super setFont:font];
  [self measureAgain];
}

/// Words of another length or size, measured again from the most they may have.
- (void)measureAgain {
  _wide = 0;
  if (self.widest > 0 && self.preferredMaxLayoutWidth != self.widest) {
    self.preferredMaxLayoutWidth = self.widest;
    [self invalidateIntrinsicContentSize];
    // as tall at the most it may have as it stood, its frame is not set again: where it stands is asked at the layout
    self.needsLayout = YES;
  }
}

- (void)layout {
  [super layout];
  [self measureGiven];
}

/// Its lines as many as the width it was given needs: a pane narrowed by scroll bars that always show, or by words of
/// another language beside it, leaves a title less than it was measured at, and the line that wrapped had no room.
- (void)setFrameSize:(NSSize)size {
  [super setFrameSize:size];
  [self measureGiven];
}

- (void)measureGiven {
  if (self.widest <= 0) return;
  // its words have the frame less its insets: measured at the whole of it, words that nearly fit lost their last line
  CGFloat given = MIN(NSWidth([self alignmentRectForFrame:self.frame]), self.widest);
  if (given < 1 || fabs(self.preferredMaxLayoutWidth - given) < 0.5) return;
  self.preferredMaxLayoutWidth = given;
  [self invalidateIntrinsicContentSize];
}

/// As tall as its words wrap where it stands, and as wide as they asked at the most it may have, by the field's own
/// measure: one given less once then asked only that, and kept its words wrapped there as the room came back.
- (NSSize)intrinsicContentSize {
  NSSize size = super.intrinsicContentSize;
  if (self.widest <= 0) return size;
  if (self.preferredMaxLayoutWidth >= self.widest - 0.5) _wide = size.width;
  return NSMakeSize(MAX(size.width, _wide), size.height);
}

/// With no words yet it is no place to stop at: VoiceOver said nothing there.
- (BOOL)isAccessibilityElement {
  return self.stringValue.length && super.isAccessibilityElement;
}

// heard as SwiftUI's own heading is, by its label and with no value: AppKit names the role only from macOS 26
- (NSAccessibilityRole)accessibilityRole {
  return self.heads ? @"AXHeading" : super.accessibilityRole;
}

- (nullable NSString *)accessibilityLabel {
  NSString *said = super.accessibilityLabel;
  return said.length || !self.heads ? said : self.stringValue;
}

- (nullable id)accessibilityValue {
  return self.heads ? nil : super.accessibilityValue;
}
@end

void MVUnheard(NSView *picture) {
  picture.accessibilityElement = NO;
  // an image view is heard by its cell
  if ([picture isKindOfClass:NSControl.class]) ((NSControl *)picture).cell.accessibilityElement = NO;
}
