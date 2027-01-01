// What can be done to one request of the Network window, written once: each by the name the parent takes it by, its
// words and its key where it has one, in groups, what a person does most first. The card's More, a row's menu and the menu
// bar's Network menu are each made from this list, so that an act cannot be in one and missing from another.
#import "Network.h"
#import "NetworkMark.h"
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
  /// The first of a group's alone: what the group does, found without reading each of its words.
  const char *symbol;
} MVDeedRow;

static const MVDeedRow kDeeds[] = {
    // ⌘C is Edit › Copy, which copies the address while the list has the keyboard: a row's menu says so
    {"networkCopyUrl", "Copy Address", 0, 0, "doc.on.doc"},
    {"networkCurl", "Copy as cURL", 'c', kCmd | kOpt | kShift, NULL},
    {"networkFetch", "Copy as fetch", 0, 0, NULL},
    {"networkUrlSession", "Copy as URLSession", 0, 0, NULL},
    {"networkKotlin", "Copy as Kotlin", 0, 0, NULL},
    {"networkPython", "Copy as Python", 0, 0, NULL},
    {NULL, NULL, 0, 0, NULL},
    {"networkOnlyHost", "Show Only This Host", 0, 0, "line.3.horizontal.decrease.circle"},
    {"networkHideHost", "Hide This Host", 0, 0, NULL},
    {NULL, NULL, 0, 0, NULL},
    {"networkRepeat", "Repeat", '\r', kCmd, "arrow.clockwise"},
    {"networkEditRepeat", "Edit and Repeat…", '\r', kCmd | kOpt, NULL},
    {"networkRepeatSome", "Repeat Several Times…", 0, 0, NULL},
    {NULL, NULL, 0, 0, NULL},
    {"networkMockFrom", "Answer It Yourself…", 'm', kCmd | kShift, "arrow.triangle.turn.up.right.diamond"},
    {"networkHoldFrom", "Pause Requests Like This", 0, 0, NULL},
    {"networkHoldAnswers", "Pause Answers Like This", 0, 0, NULL},
    {NULL, NULL, 0, 0, NULL},
    {"networkCompare", "Compare with Earlier", 'd', kCmd | kShift, "arrow.left.arrow.right"},
    {NULL, NULL, 0, 0, NULL},
    {"networkPin", "Pin", 0, 0, "pin"},
    {"networkColor", "Color", 0, 0, NULL},
    {"networkNote", "Note…", 0, 0, NULL},
    {"networkSaveSome", "Save as HAR…", 's', kCmd | kShift, NULL},
    {"networkApi", "Save as OpenAPI…", 0, 0, NULL},
    {NULL, NULL, 0, 0, NULL},
    {"networkRequestWindow", "Open in Window", 'o', kCmd | kOpt, "macwindow"},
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

BOOL MVNetworkCopies(NSString *name) {
  return [@[@"networkCurl", @"networkFetch", @"networkUrlSession", @"networkKotlin", @"networkPython"] containsObject:name];
}

NSString *MVNetworkDeedTitle(NSString *name, BOOL real) {
  const MVDeedRow *row = deedNamed(name);
  if (!row) return name;
  NSString *title = @(row->title);
  // a copy made with real values says so where it is chosen, as what it copies is no longer hidden
  return MVWord(MVNetworkCopies(name) && real ? [title stringByAppendingString:@" with Real Values"] : title);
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
    if (row->symbol) item.image = MVSystemSymbol(@(row->symbol), nil);
    item.target = target;
    if ([item.identifier isEqual:@"networkColor"]) item.submenu = MVNetworkColorMenu(item.title, target, action);
  }
  return menu;
}

/// An item that does nothing now says why under the pointer, as the pane does: greyed alone, it read as broken.
BOOL MVNetworkDeedValid(NSMenuItem *item, NSString *_Nullable whyOff, BOOL real) {
  if (deedNamed(item.identifier)) item.title = MVNetworkDeedTitle(item.identifier, real);
  item.toolTip = whyOff ? MVWord(whyOff) : nil;
  return !whyOff;
}
