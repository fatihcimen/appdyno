// The colours a person marks a request with, and what is said of a mark.
#import "NetworkMark.h"
#import "List.h"
#import "Network.h"
#import "Words.h"

static NSString *const kDeed = @"networkColor.";

/// Each by the name the parent keeps it by, in the order of a rainbow.
static const struct {
  const char *name, *title;
} kColors[] = {{"red", "Red"}, {"orange", "Orange"}, {"yellow", "Yellow"}, {"green", "Green"}, {"blue", "Blue"}, {"purple", "Purple"}};
enum { kColorCount = sizeof kColors / sizeof kColors[0] };

static NSColor *_Nullable colorNamed(NSString *_Nullable name) {
  return @{@"red": NSColor.systemRedColor,
           @"orange": NSColor.systemOrangeColor,
           @"yellow": NSColor.systemYellowColor,
           @"green": NSColor.systemGreenColor,
           @"blue": NSColor.systemBlueColor,
           @"purple": NSColor.systemPurpleColor}[name ?: @""];
}

NSString *MVNetworkMarkChosen(NSString *deed) {
  return [deed hasPrefix:kDeed] ? [deed substringFromIndex:kDeed.length] : nil;
}

NSMenu *MVNetworkColorMenu(NSString *title, id target, SEL action) {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:title];
  for (NSUInteger i = 0; i <= kColorCount; i++) {
    BOOL none = i == kColorCount;
    if (none) [menu addItem:NSMenuItem.separatorItem];
    NSString *name = none ? @"" : @(kColors[i].name);
    NSMenuItem *item = [menu addItemWithTitle:MVWord(none ? @"No Color" : @(kColors[i].title)) action:action keyEquivalent:@""];
    item.identifier = [kDeed stringByAppendingString:name];
    item.target = target;
    NSColor *color = colorNamed(name);
    if (color) item.image = MVSymbol(@"circle.fill", color, 12, NSFontWeightRegular);
  }
  return menu;
}

void MVNetworkMarkState(NSMenuItem *item, NSDictionary *mark) {
  BOOL is = [MVNetworkMarkChosen(item.identifier) isEqual:mark[@"color"] ?: @""];
  item.state = is ? NSControlStateValueOn : NSControlStateValueOff;
}

NSColor *MVNetworkMarkColor(NSDictionary *mark) {
  return colorNamed(mark[@"color"]);
}

NSString *MVNetworkMarkSays(NSDictionary *mark) {
  NSMutableArray<NSString *> *says = [NSMutableArray array];
  for (NSUInteger i = 0; i < kColorCount; i++)
    if ([@(kColors[i].name) isEqual:mark[@"color"]]) [says addObject:MVWord(@(kColors[i].title))];
  if ([mark[@"note"] length]) [says addObject:MVFormat(@"note: %@", @[mark[@"note"]])];
  return says.count ? [says componentsJoinedByString:@", "] : nil;
}

void MVNetworkMarkRow(MVRow *row, NSDictionary *mark) {
  NSString *says = MVNetworkMarkSays(mark);
  if (!says) return;
  row.mark = mark;
  row.says = [NSString stringWithFormat:@"%@, %@", row.says ?: row.title, says];
  if ([mark[@"note"] length]) row.finds = [NSString stringWithFormat:@"%@ %@", row.finds ?: @"", mark[@"note"]];
}
