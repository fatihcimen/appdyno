// The hub's places in View, and File › Open Recent: what it holds, what each is named, and what it leaves out.
#import "HubParts.h"
#import "Recent.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

/// What opens a file here: it only hears which.
@interface MVHearsFiles : NSObject <MVFileOpener>
@property(nonatomic) BOOL opensFlows;
@property(nonatomic, copy) NSString *heard;
@end

@implementation MVHearsFiles
- (void)openFile:(NSString *)file {
  self.heard = file;
}
@end

static NSMenu *menuIn(NSMenu *bar, NSString *title) {
  return [bar itemWithTitle:MVWord(title)].submenu;
}

/// A folder of the test's own, with an empty file at each of `paths`.
static NSString *folderOf(NSArray<NSString *> *paths) {
  NSString *folder = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-recent-%d", getpid()]];
  for (NSString *path in paths) {
    NSString *file = [folder stringByAppendingPathComponent:path];
    [NSFileManager.defaultManager createDirectoryAtPath:file.stringByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:nil];
    [[NSData data] writeToFile:file atomically:NO];
  }
  return folder;
}

static NSArray<NSString *> *titlesOf(MVRecentFiles *recent) {
  NSMenu *menu = [NSMenu new];
  [recent menuNeedsUpdate:menu];
  return [menu.itemArray valueForKey:@"title"];
}

static void checkList(NSUserDefaults *store) {
  NSString *report = @"shop/appdyno-artifacts/index.html", *twin = @"old/shop/appdyno-artifacts/index.html", *har = @"ci run.har", *flow = @"login.flow";
  NSString *folder = folderOf(@[report, twin, har, flow]);
  NSString * (^at)(NSString *) = ^(NSString *path) { return [folder stringByAppendingPathComponent:path]; };
  MVRecentFiles *recent = [[MVRecentFiles alloc] initWithStore:store];
  for (NSString *path in @[report, har, flow, har]) [recent note:at(path)];
  NSArray *noted = @[at(har), at(flow), at(report)];
  MVCheck(@"recent: the newest is first, and a file opened again is there once", [recent.files isEqual:noted], [recent.files componentsJoinedByString:@" "]);
  NSString *clear = MVWord(@"Clear Menu"), *shop = MVFormat(@"Report of %@", @[@"shop"]);
  NSArray *named = @[har, flow, shop, @"", clear];
  MVCheck(@"recent: a report goes by its project, any other file by its own name, and Clear Menu ends it", [titlesOf(recent) isEqual:named], [titlesOf(recent) componentsJoinedByString:@" | "]);

  [recent note:at(twin)];
  NSArray<NSString *> *titles = titlesOf(recent);
  MVCheck(@"recent: two reports of one name are told apart by their folders", [titles[0] containsString:@"old/shop"] && [titles[0] hasPrefix:shop] && [titles[3] hasPrefix:shop] && ![titles[3] isEqual:titles[0]], [titles componentsJoinedByString:@" | "]);

  [NSFileManager.defaultManager removeItemAtPath:at(har) error:nil];
  NSArray *left = @[at(twin), at(flow), at(report)];
  BOOL gone = [recent.files isEqual:left];
  folderOf(@[har]);
  MVCheck(@"recent: a file that is gone leaves the list, and does not come back with a new one of its name", gone && [recent.files isEqual:left], [recent.files componentsJoinedByString:@" "]);

  NSMutableArray<NSString *> *many = [NSMutableArray array];
  for (NSUInteger i = 0; i < 12; i++) [many addObject:[NSString stringWithFormat:@"%lu.har", (unsigned long)i]];
  folderOf(many);
  for (NSString *path in many) [recent note:at(path)];
  MVCheck(@"recent: it keeps ten", recent.files.count == 10 && [recent.files[0] isEqual:at(@"11.har")] && [recent.files[9] isEqual:at(@"2.har")], [recent.files componentsJoinedByString:@" "]);
  [NSFileManager.defaultManager removeItemAtPath:folder error:nil];
}

static void checkOpens(NSUserDefaults *store) {
  NSString *folder = folderOf(@[@"a.har", @"b.flow", @"c.yaml"]);
  NSString *har = [folder stringByAppendingPathComponent:@"a.har"], *flow = [folder stringByAppendingPathComponent:@"b.flow"], *maestro = [folder stringByAppendingPathComponent:@"c.yaml"];
  MVRecentFiles *recent = [[MVRecentFiles alloc] initWithStore:store];
  [recent clearRecent:nil];
  NSMenu *menu = [NSMenu new];
  [recent menuNeedsUpdate:menu];
  MVCheck(@"recent: with none, Clear Menu stands alone and dimmed", menu.numberOfItems == 1 && ![recent validateMenuItem:menu.itemArray[0]], [titlesOf(recent) componentsJoinedByString:@" | "]);

  [recent note:har];
  [recent note:maestro];
  [recent note:flow];
  MVHearsFiles *hub = [MVHearsFiles new];
  recent.opener = hub;
  [recent menuNeedsUpdate:menu];
  NSMenuItem *flows = menu.itemArray[0], *tests = menu.itemArray[1], *hars = menu.itemArray[2];
  BOOL dimmed = ![recent validateMenuItem:flows] && [flows.toolTip isEqual:MVWord(@"Choose a running device first.")] && ![recent validateMenuItem:tests] && [recent validateMenuItem:hars];
  hub.opensFlows = YES;
  MVCheck(@"recent: a flow and a Maestro test wait for a device and say so, a HAR file does not", dimmed && [recent validateMenuItem:flows] && [recent validateMenuItem:tests] && [flows.toolTip hasSuffix:@"b.flow"], flows.toolTip);
  [menu performActionForItemAtIndex:2];
  MVCheck(@"recent: an item opens its file", [hub.heard isEqual:har], hub.heard);
  [recent clearRecent:nil];
  MVCheck(@"recent: Clear Menu forgets them all", !recent.files.count, nil);

  NSArray *before = MVRecentFiles.shared.files;
  [MVRecentFiles opened:har];
  MVCheck(@"recent: a test's window, and one kept behind, note nothing", [MVRecentFiles.shared.files isEqual:before] && ![before containsObject:har], nil);
  [NSFileManager.defaultManager removeItemAtPath:folder error:nil];
}

static void checkMenus(MVHub *hub) {
  NSMutableArray<NSString *> *places = [NSMutableArray array];
  BOOL recents = YES;
  for (NSMenu *bar in @[MVHubMenu(hub), MVMainMenu(nil)]) {
    NSMenu *file = menuIn(bar, @"File");
    NSMenuItem *recent = [file itemWithTitle:MVWord(@"Open Recent")];
    recents &= recent.submenu.delegate == MVRecentFiles.shared && [file indexOfItem:recent] == [file indexOfItemWithTitle:MVWord(@"Open…")] + 1;
    NSMutableArray *found = [NSMutableArray array];
    for (NSString *place in @[@"Network", @"Tests", @"AI Clients", @"Help"]) {
      NSMenuItem *item = [menuIn(bar, @"View") itemWithTitle:MVWord(place)];
      BOOL held = item.keyEquivalentModifierMask == (NSEventModifierFlagControl | NSEventModifierFlagCommand);
      [found addObject:item ? [held ? @"⌃⌘" : @"" stringByAppendingString:item.keyEquivalent] : @"none"];
    }
    [places addObject:[found componentsJoinedByString:@" "]];
  }
  MVCheck(@"recent: File has it under Open…, in the hub and in a device's window", recents, nil);
  NSArray *hoped = @[@"⌃⌘1 ⌃⌘2 ⌃⌘3 ⌃⌘4", @"none none none none"];
  MVCheck(@"menus: View has the hub's places, each with its key, and a device's window has none", [places isEqual:hoped], [places componentsJoinedByString:@" | "]);

  NSMutableArray<NSString *> *went = [NSMutableArray array];
  NSMenu *view = menuIn(MVHubMenu(hub), @"View");
  for (NSString *place in @[@"Network", @"Tests", @"AI Clients"]) {
    NSMenuItem *item = [view itemWithTitle:MVWord(place)];
    if (item.action && [hub respondsToSelector:item.action]) [NSApp sendAction:item.action to:hub from:item];
    NSMutableArray<NSString *> *on = [NSMutableArray array];
    for (NSString *each in @[@"Network", @"Tests", @"AI Clients"]) {
      NSMenuItem *one = [view itemWithTitle:MVWord(each)];
      if (one && [hub validateMenuItem:one] && one.state == NSControlStateValueOn) [on addObject:each];
    }
    if ([on isEqual:@[place]] && [hub standsAt:place]) [went addObject:place];
  }
  MVCheck(@"menus: each goes to its place, and the one that stands has the mark", went.count == 3, [went componentsJoinedByString:@" "]);
  MVCheck(@"recent: the hub opens a flow only with a device chosen", !hub.opensFlows, nil);
}

void MVCheckRecent(void) {
  NSString *domain = MVTestDomain(@"recent");
  NSUserDefaults *store = [[NSUserDefaults alloc] initWithSuiteName:domain];
  checkList(store);
  checkOpens(store);
  [store removePersistentDomainForName:domain];
  checkMenus(MVOpenHub(NO));
}
