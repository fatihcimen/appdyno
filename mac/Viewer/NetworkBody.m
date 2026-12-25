// What a request's headers are on its card: names and values, a value that was hidden quiet.
#import "Choices.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kLine = 16, kNames = 104, kNamesMost = 260;

static NSFont *mono(void) {
  return MVPaneMono(11, NSFontWeightRegular);
}

/// A line, and the headers' names, as tall and as wide as the text size chosen makes them.
static double grown(double size) {
  return size * MVPaneTextScale();
}

static NSDictionary *inked(NSColor *color, NSParagraphStyle *_Nullable set) {
  return set ? @{NSFontAttributeName: mono(), NSForegroundColorAttributeName: color, NSParagraphStyleAttributeName: set} : @{NSFontAttributeName: mono(), NSForegroundColorAttributeName: color};
}

NSAttributedString *MVNetworkHeadersText(NSArray<NSArray *> *groups) {
  NSMutableAttributedString *out = [NSMutableAttributedString new];
  // the names a column as wide as the widest of them, up to a point, and each value from one left edge beside it
  double names = grown(kNames);
  for (NSArray *group in groups)
    for (NSDictionary *header in [group[1] isKindOfClass:NSArray.class] ? group[1] : @[])
      if ([header isKindOfClass:NSDictionary.class]) names = MAX(names, ceil([[header[@"name"] description] sizeWithAttributes:inked(MVInkColor(), nil)].width) + 16);
  names = MIN(names, grown(kNamesMost));
  NSMutableParagraphStyle *set = [NSMutableParagraphStyle new];
  set.minimumLineHeight = grown(kLine);
  set.tabStops = @[[[NSTextTab alloc] initWithTextAlignment:NSTextAlignmentLeft location:names options:@{}]];
  set.headIndent = names;
  // a value wraps at its words and after its hyphens, as text does: by the letter a line ended inside a word
  set.lineBreakMode = NSLineBreakByWordWrapping;
  set.paragraphSpacing = 4;
  for (NSArray *group in groups) {
    NSArray<NSDictionary *> *headers = [group[1] isKindOfClass:NSArray.class] ? group[1] : @[];
    if (out.length) [out appendAttributedString:[[NSAttributedString alloc] initWithString:@"\n"]];
    [out appendAttributedString:[[NSAttributedString alloc] initWithString:[group[0] stringByAppendingString:@"\n"] attributes:@{NSFontAttributeName: MVPaneFont(11, NSFontWeightSemibold), NSForegroundColorAttributeName: MVQuietColor()}]];
    if (!headers.count) [out appendAttributedString:[[NSAttributedString alloc] initWithString:[MVWord(@"None") stringByAppendingString:@"\n"] attributes:inked(MVQuietColor(), set)]];
    for (NSDictionary *header in headers) {
      if (![header isKindOfClass:NSDictionary.class]) continue;
      [out appendAttributedString:[[NSAttributedString alloc] initWithString:[[header[@"name"] description] stringByAppendingString:@"\t"] attributes:inked(MVQuietColor(), set)]];
      [out appendAttributedString:[[NSAttributedString alloc] initWithString:[[header[@"value"] description] stringByAppendingString:@"\n"] attributes:inked([header[@"value"] isEqual:@"•••"] ? MVQuietColor() : MVInkColor(), set)]];
    }
  }
  return out;
}
