// What can be done to one request of the Network window, written once: each by the name the parent takes it by, its
// words and its key where it has one, in the order a person meets them. The card's Actions, a row's menu and the menu
// bar's Network menu are each made from this list, so that an act cannot be in one and missing from another.
#import "Network.h"
#import "Words.h"

/// The keys beside a deed's letter, as constants a table of them can be made of.
enum { kCmd = NSEventModifierFlagCommand,
       kShift = NSEventModifierFlagShift,
       kOpt = NSEventModifierFlagOption,
       kCtl = NSEventModifierFlagControl };

typedef struct {
  /// No name: a line between two groups.
  const char *name, *title;
  unichar key;
  NSEventModifierFlags mods;
} MVDeedRow;

static const MVDeedRow kDeeds[] = {
    {"networkRequestWindow", "Open in Window", 'o', kCmd | kOpt},
    {"networkCompare", "Compare", 'd', kCmd | kShift},
    {NULL, NULL, 0, 0},
    {"networkCurl", "Copy as cURL", 'c', kCmd | kOpt | kShift},
    {"networkFetch", "Copy as fetch", 0, 0},
    {"networkUrlSession", "Copy as URLSession", 0, 0},
    {"networkCopyUrl", "Copy Address", 0, 0},
    {NULL, NULL, 0, 0},
    {"networkMockFrom", "Mock This Answer", 0, 0},
    {"networkRepeat", "Repeat", 'r', kCmd | kCtl},
    {"networkEditRepeat", "Edit and Repeat", 0, 0},
    {NULL, NULL, 0, 0},
    {"networkHoldFrom", "Pause Requests Like This", 0, 0},
    {"networkHoldAnswers", "Pause Answers Like This", 0, 0},
    {"networkOnlyHost", "Show Only This Host", 0, 0},
};

enum { kDeedCount = sizeof kDeeds / sizeof kDeeds[0] };

static const MVDeedRow *_Nullable deedNamed(NSString *_Nullable name) {
  for (NSUInteger i = 0; name && i < kDeedCount; i++)
    if (kDeeds[i].name && [name isEqual:@(kDeeds[i].name)]) return &kDeeds[i];
  return NULL;
}

NSArray<NSString *> *MVNetworkDeedNames(void) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSUInteger i = 0; i < kDeedCount; i++)
    if (kDeeds[i].name) [names addObject:@(kDeeds[i].name)];
  return names;
}

NSString *MVNetworkDeedTitle(NSString *name, BOOL real) {
  const MVDeedRow *row = deedNamed(name);
  if (!row) return name;
  NSString *title = @(row->title);
  // a copy made with real values says so where it is chosen, as what it copies is no longer hidden
  BOOL copies = [@[@"networkCurl", @"networkFetch", @"networkUrlSession"] containsObject:name];
  return MVWord(copies && real ? [title stringByAppendingString:@" with Real Values"] : title);
}

NSMenu *MVNetworkDeedsMenu(NSString *title, id _Nullable target, SEL action) {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:title];
  for (NSUInteger i = 0; i < kDeedCount; i++) {
    const MVDeedRow *row = &kDeeds[i];
    if (!row->name) {
      [menu addItem:NSMenuItem.separatorItem];
      continue;
    }
    NSMenuItem *item = [menu addItemWithTitle:MVWord(@(row->title)) action:action keyEquivalent:row->key ? [NSString stringWithCharacters:&row->key length:1] : @""];
    item.keyEquivalentModifierMask = row->mods;
    item.identifier = @(row->name);
    item.target = target;
  }
  return menu;
}

/// An item that does nothing now says why under the pointer, as the pane does: greyed alone, it read as broken.
BOOL MVNetworkDeedValid(NSMenuItem *item, NSString *_Nullable whyOff, BOOL real) {
  if (deedNamed(item.identifier)) item.title = MVNetworkDeedTitle(item.identifier, real);
  item.toolTip = whyOff ? MVWord(whyOff) : nil;
  return !whyOff;
}
