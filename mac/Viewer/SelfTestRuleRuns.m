// A button's title drawn partly in a colour of the app's own, as a scope's box in Settings' Figma pane says Figma's name
// after its words: each such run a label of its own beside the sweep's picture, read for contrast as a field's words
// are. A title wholly in one colour, as each AppKit makes is, is AppKit's to draw, and is not read, as none was. And
// the lines of the Flow pane's details, a text view, read as a label's words are.
#import "FlowPane.h"
#import "SelfTest.h"

void MVTitleRunLabels(NSButton *button, NSWindow *window, NSMutableArray<NSDictionary *> *labels) {
  NSAttributedString *title = button.attributedTitle;
  if (!title.length) return;
  // laid out as the cell lays it out: one line, from the left of the title's rect, on the button's own first baseline
  NSTextStorage *storage = [[NSTextStorage alloc] initWithAttributedString:title];
  NSLayoutManager *layout = [NSLayoutManager new];
  NSTextContainer *container = [[NSTextContainer alloc] initWithSize:NSMakeSize(CGFLOAT_MAX, CGFLOAT_MAX)];
  container.lineFragmentPadding = 0;
  [layout addTextContainer:container];
  [storage addLayoutManager:layout];
  NSRect drawn = [button.cell titleRectForBounds:button.bounds];
  double line = button.firstBaselineOffsetFromTop - [layout locationForGlyphAtIndex:0].y;
  [title enumerateAttribute:NSForegroundColorAttributeName
                    inRange:NSMakeRange(0, title.length)
                    options:0
                 usingBlock:^(id color, NSRange range, __unused BOOL *stop) {
                   if (!color || range.length == title.length) return;
                   NSRect run = [layout boundingRectForGlyphRange:[layout glyphRangeForCharacterRange:range actualCharacterRange:NULL] inTextContainer:container];
                   double top = line + NSMinY(run);
                   NSRect in = NSMakeRect(NSMinX(drawn) + NSMinX(run), button.isFlipped ? top : NSHeight(button.bounds) - top - NSHeight(run), NSWidth(run), NSHeight(run));
                   NSRect at = [button convertRect:in toView:nil];
                   NSFont *font = [title attribute:NSFontAttributeName atIndex:range.location effectiveRange:NULL] ?: button.font;
                   NSFontWeight weight = [[font.fontDescriptor objectForKey:NSFontTraitsAttribute][NSFontWeightTrait] doubleValue];
                   NSMutableDictionary *label = [@{@"text": [title.string substringWithRange:range],
                                                   @"x": @(NSMinX(at)),
                                                   @"y": @(NSHeight(window.frame) - NSMaxY(at)),
                                                   @"w": @(NSWidth(at)),
                                                   @"h": @(NSHeight(at)),
                                                   @"size": @(font.pointSize),
                                                   @"bold": @(weight >= NSFontWeightSemibold)} mutableCopy];
                   if (!button.isEnabled) label[@"enabled"] = @NO;
                   [labels addObject:label];
                 }];
}

void MVDetailLabels(NSScrollView *scroll, NSWindow *window, NSMutableArray<NSDictionary *> *labels, NSMutableArray<NSString *> *stuck) {
  if (![scroll isKindOfClass:MVFlowDetail.class]) return;
  NSTextView *text = scroll.documentView;
  NSLayoutManager *layout = text.layoutManager;
  NSRect seen = NSInsetRect(text.visibleRect, -0.5, -0.5);
  CGFloat room = NSHeight(scroll.contentView.bounds);
  [layout enumerateLineFragmentsForGlyphRange:[layout glyphRangeForTextContainer:text.textContainer]
                                   usingBlock:^(__unused NSRect rect, NSRect used, __unused NSTextContainer *box, NSRange glyphs, __unused BOOL *stop) {
                                     NSString *words = [[text.string substringWithRange:[layout characterRangeForGlyphRange:glyphs actualGlyphRange:NULL]] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
                                     NSRect line = NSOffsetRect(used, text.textContainerOrigin.x, text.textContainerOrigin.y);
                                     if (!words.length) return;
                                     // taller than the details' room, no scroll of theirs brings it clear
                                     if (NSHeight(line) > room + 0.5) [stuck addObject:words];
                                     if (!NSContainsRect(seen, line)) return;
                                     NSRect at = [text convertRect:line toView:nil];
                                     [labels addObject:@{@"text": words,
                                                         @"x": @(NSMinX(at)),
                                                         @"y": @(NSHeight(window.frame) - NSMaxY(at)),
                                                         @"w": @(NSWidth(at)),
                                                         @"h": @(NSHeight(at)),
                                                         @"size": @(text.font.pointSize),
                                                         @"bold": @NO}];
                                   }];
}

/// A box whose title says its words and then a run in red: the run alone is a label, and every red point drawn stands
/// in its frame, its middle band among them; the words in the control's own colour are none, nor are those of a plain
/// box, a push button and a pop-up button beside it, whose titles AppKit makes.
void MVCheckTitleRuns(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 60) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
  window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
  NSButton *box = [NSButton checkboxWithTitle:@"" target:nil action:nil];
  NSMutableAttributedString *title = [[NSMutableAttributedString alloc] initWithString:@"Post comments " attributes:@{NSFontAttributeName: box.font}];
  [title appendAttributedString:[[NSAttributedString alloc] initWithString:@"file_comments:write" attributes:@{NSFontAttributeName: [NSFont monospacedSystemFontOfSize:NSFont.smallSystemFontSize weight:NSFontWeightRegular], NSForegroundColorAttributeName: NSColor.redColor}]];
  box.attributedTitle = title;
  [box sizeToFit];
  [box setFrameOrigin:NSMakePoint(20, 20)];
  [window.contentView addSubview:box];
  NSPopUpButton *pop = [[NSPopUpButton alloc] initWithFrame:NSMakeRect(0, 0, 120, 25) pullsDown:NO];
  [pop addItemWithTitle:@"Pop-up"];
  NSMutableArray<NSDictionary *> *labels = [NSMutableArray array];
  for (NSButton *button in @[box, [NSButton checkboxWithTitle:@"Plain box" target:nil action:nil], [NSButton buttonWithTitle:@"Push" target:nil action:nil], pop]) MVTitleRunLabels(button, window, labels);
  NSView *content = window.contentView;
  NSBitmapImageRep *picture = [content bitmapImageRepForCachingDisplayInRect:content.bounds];
  [content cacheDisplayInRect:content.bounds toBitmapImageRep:picture];
  double scale = picture.pixelsWide / NSWidth(content.bounds);
  NSDictionary *label = labels.firstObject;
  NSRect frame = NSMakeRect([label[@"x"] doubleValue], [label[@"y"] doubleValue], [label[@"w"] doubleValue], [label[@"h"] doubleValue]);
  NSRect band = NSMakeRect(NSMinX(frame), NSMinY(frame) + NSHeight(frame) / 4, NSWidth(frame), NSHeight(frame) / 2);
  NSUInteger inside = 0, inBand = 0, outside = 0;
  NSRect red = NSZeroRect;
  for (NSInteger y = 0; y < picture.pixelsHigh; y++)
    for (NSInteger x = 0; x < picture.pixelsWide; x++) {
      NSColor *c = [[picture colorAtX:x y:y] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
      if (c.redComponent < 0.6 || c.greenComponent > 0.35 || c.blueComponent > 0.35) continue;
      NSPoint p = NSMakePoint(x / scale, y / scale);
      if (NSPointInRect(p, NSInsetRect(frame, -1, -1))) inside++;
      else outside++;
      if (NSPointInRect(p, band)) inBand++;
      red = NSUnionRect(red, NSMakeRect(p.x, p.y, 1 / scale, 1 / scale));
    }
  MVCheck(@"sweep: the run of a button's title in a colour of the app's own is a label of its own, framed where it is drawn, and the words in the control's colour are none", labels.count == 1 && [label[@"text"] isEqual:@"file_comments:write"] && [label[@"size"] doubleValue] == NSFont.smallSystemFontSize && inside > 0 && inBand > 0 && outside == 0, [NSString stringWithFormat:@"%@; red points %lu in its frame, %lu in its middle band, %lu outside; red drawn in %@, framed %@", labels, (unsigned long)inside, (unsigned long)inBand, (unsigned long)outside, NSStringFromRect(red), NSStringFromRect(frame)]);
}
