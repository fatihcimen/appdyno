// A fold's chevron, which turns at once: the Device pane's and the Network pane's iPhone card share it.
#import "FoldButton.h"
#import "Style.h"

@implementation MVFoldButton

+ (instancetype)foldNamed:(NSString *)name target:(id)target action:(SEL)action {
  MVFoldButton *fold = [self new];
  // a toggle draws its other image while on, and turns its state as it is clicked or pressed, with no motion
  [fold setButtonType:NSButtonTypeToggle];
  fold.bordered = NO;
  fold.title = @"";
  fold.imagePosition = NSImageOnly;
  NSImageSymbolConfiguration *size = [NSImageSymbolConfiguration configurationWithPointSize:11 weight:NSFontWeightSemibold];
  fold.image = [[NSImage imageWithSystemSymbolName:@"chevron.right" accessibilityDescription:nil] imageWithSymbolConfiguration:size];
  fold.alternateImage = [[NSImage imageWithSystemSymbolName:@"chevron.down" accessibilityDescription:nil] imageWithSymbolConfiguration:size];
  fold.contentTintColor = MVQuietColor();
  fold.identifier = name;
  fold.target = target;
  fold.action = action;
  // the least a pointer is sure to land on, its chevron in the middle of it
  [fold.widthAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  [fold.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  return fold;
}

/// A key's press turns it at once, and once, from itself: AppKit's own showed the press by holding the main thread 105
/// ms. Disabled or hidden, it does nothing; VoiceOver hears the value it turned to.
- (void)performClick:(id)sender {
  if (!self.enabled || self.isHiddenOrHasHiddenAncestor) return;
  [self setNextState];
  [self sendAction:self.action to:self.target];
  NSAccessibilityPostNotification(self, NSAccessibilityValueChangedNotification);
}

/// VoiceOver's press, the same as a key's.
- (BOOL)accessibilityPerformPress {
  if (!self.enabled || self.isHiddenOrHasHiddenAncestor) return NO;
  [self performClick:self];
  return YES;
}

- (NSAccessibilityRole)accessibilityRole {
  return NSAccessibilityDisclosureTriangleRole;
}

- (BOOL)isAccessibilityExpanded {
  return self.state == NSControlStateValueOn;
}

@end
