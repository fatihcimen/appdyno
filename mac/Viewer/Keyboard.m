// Typing, through the system's own text input: a dead key, an accent held down and an input method all end in
// `insertText:`, and what does not type goes as a key. What is typed reaches the device and nothing else.
#import "Toast.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

// the most a paste carries: typed one key at a time, a long text would hold the device for minutes
static const NSUInteger kPasteLimit = 4096;

@implementation MVView (Typing)

- (void)keyDown:(NSEvent *)event {
  MVWindow *shown = [self.menuTarget respondsToSelector:@selector(backToLive)] ? (MVWindow *)self.menuTarget : nil;
  // ⌃⇥ and ⌃⇧⇥ leave the picture, as they leave any view of a Mac's that takes ⇥, and ⇥ too while the device has not the
  // keyboard, as over a past screen, which stays: no key holds a person on the picture
  if (event.keyCode == kVK_Tab && (!self.takesKeys || shown.looksBack || event.modifierFlags & NSEventModifierFlagControl)) {
    if (event.modifierFlags & NSEventModifierFlagShift) [self.window selectPreviousKeyView:self];
    else [self.window selectNextKeyView:self];
    return;
  }
  // over a past screen no other key is the device's: the first one has the device back
  if ([shown backToLive]) return;
  // Esc ends Select Element, and is the device's again after it
  if (event.keyCode == kVK_Escape && [self.menuTarget respondsToSelector:@selector(endSelecting)] && [(MVWindow *)self.menuTarget endSelecting]) return;
  if (!self.takesKeys) return [self sayKeyDropped];
  uint16_t usage = MVUsageOfKeyCode(event.keyCode);
  if (usage && !self.hasMarkedText) {
    MVEmitFrom(self, @{@"op": @"key", @"page": @7, @"usage": @(usage), @"state": @1});
    return;
  }
  // a dead key has no characters yet: it is the system's to compose
  if (event.characters.length == 0 || MVIsTypedText(event.characters, event.modifierFlags)) [self interpretKeyEvents:@[event]];
}

/// A key typed into the window before a click there goes nowhere, and says so once, where the window takes input at all.
- (void)sayKeyDropped {
  if (!self.inputOn || self.keyDropSaid || ![self.window.delegate respondsToSelector:@selector(sayNote:)]) return;
  self.keyDropSaid = YES;
  [(MVWindow *)self.window.delegate sayNote:@"Click the screen to type"];
}

- (void)keyUp:(NSEvent *)event {
  if (!self.takesKeys) return;
  uint16_t usage = MVUsageOfKeyCode(event.keyCode);
  if (usage) MVEmitFrom(self, @{@"op": @"key", @"page": @7, @"usage": @(usage), @"state": @2});
}

- (void)paste:(nullable id)sender {
  if (!self.takesPointer) return;
  NSString *text = [NSPasteboard.generalPasteboard stringForType:NSPasteboardTypeString];
  if (!text.length) return;
  if (text.length > kPasteLimit) {
    // what came of the paste, said at the device's foot: in the capsule it was cut short, and gone in 4 s
    MVToast(self, MVFormat(@"Pasted the first %@ of %@ characters", @[MVCount(kPasteLimit), MVCount(text.length)]), nil, nil);
    text = [text substringToIndex:[text rangeOfComposedCharacterSequenceAtIndex:kPasteLimit].location];
  }
  MVEmitFrom(self, @{@"op": @"text", @"s": text});
}

- (void)insertText:(id)string replacementRange:(NSRange)range {
  self.composing = nil;
  // dictation and an accent's popup come here with no key, so `keyDown:` has not asked
  if (self.takesKeys) [self typeText:[string isKindOfClass:NSAttributedString.class] ? [string string] : string];
}

- (void)typeText:(NSString *)text {
  if (text.length) MVEmitFrom(self, @{@"op": @"text", @"s": text});
}

- (void)setMarkedText:(id)string selectedRange:(NSRange)selected replacementRange:(NSRange)range {
  self.composing = [string isKindOfClass:NSAttributedString.class] ? [string string] : string;
}

- (void)unmarkText {
  self.composing = nil;
}

- (BOOL)hasMarkedText {
  return self.composing.length > 0;
}

- (NSRange)markedRange {
  return self.hasMarkedText ? NSMakeRange(0, self.composing.length) : NSMakeRange(NSNotFound, 0);
}

- (NSRange)selectedRange {
  return NSMakeRange(self.composing.length, 0);
}

- (NSArray<NSAttributedStringKey> *)validAttributesForMarkedText {
  return @[];
}

- (nullable NSAttributedString *)attributedSubstringForProposedRange:(NSRange)range actualRange:(nullable NSRangePointer)actual {
  return nil;
}

- (NSUInteger)characterIndexForPoint:(NSPoint)point {
  return 0;
}

/// The middle of the screen: the device's caret is not known here, and an accent's popup needs a place.
- (NSRect)firstRectForCharacterRange:(NSRange)range actualRange:(nullable NSRangePointer)actual {
  NSRect middle = NSMakeRect(NSMidX(self.bounds), NSMidY(self.bounds), 1, 18);
  return [self.window convertRectToScreen:[self convertRect:middle toView:nil]];
}

- (void)doCommandBySelector:(SEL)selector {
  // what is no text here is a key, and went as one: nothing beeps
}

@end
