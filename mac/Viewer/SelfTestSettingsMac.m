// Settings' This Mac: what appdyno does for this Mac itself, there where the hub's window is, whose parent runs it. What
// stands there is what can be done now, by real clicks, in the app and in a copy run by npm.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestSettings.h"
#import "SelfTestSweepRules.h"
#import "SettingsParts.h"
#import "Updates.h"
#import "Words.h"

/// Settings opened anew on This Mac, as a person opens it: what stood there from before is made again.
static NSView *opened(void) {
  MVSettings *settings = MVSettings.shared;
  [settings.window close];
  [settings setValue:nil forKey:@"window"];
  [settings show];
  [settings showPane:MVSettingsMac];
  MVPump(0.05);
  return settings.window.contentView;
}

/// The commands offered, by their names.
static NSString *offered(void) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *name in @[@"path-on", @"path-off", @"tools", @"update"])
    if (MVSettingsShown([@"run:" stringByAppendingString:name])) [names addObject:name];
  return [names componentsJoinedByString:@" "];
}

static void hear(NSDictionary *run) {
  [MVSettings.shared heardRun:run];
  MVPump(0.05);
}

static BOOL fits(NSString **was) {
  NSView *page = MVSettings.shared.window.contentView;
  [page layoutSubtreeIfNeeded];
  *was = [NSString stringWithFormat:@"%.0f tall for %.0f", NSHeight(page.frame), page.fittingSize.height];
  return fabs(NSHeight(page.frame) - page.fittingSize.height) < 1;
}

static BOOL says(NSString *english) {
  NSMutableArray<NSView *> *all = [NSMutableArray arrayWithObject:MVSettings.shared.window.contentView];
  for (NSUInteger at = 0; at < all.count; at++) {
    NSView *view = all[at];
    if ([view isKindOfClass:NSTextField.class] && !view.hiddenOrHasHiddenAncestor && [((NSTextField *)view).stringValue containsString:MVWord(english)]) return YES;
    [all addObjectsFromArray:view.subviews];
  }
  return NO;
}

/// One row for the PATH, by how it stands: Add and Remove stood under each other, whichever could be done.
static void checkPath(NSMutableArray<NSDictionary *> *asked) {
  NSString *folder = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-path-%d", getpid()]];
  [NSFileManager.defaultManager createDirectoryAtPath:folder withIntermediateDirectories:YES attributes:nil error:NULL];
  NSString *link = [folder stringByAppendingPathComponent:@"appdyno"], *size = nil;
  MVMacSettings.link = link;
  opened();
  NSString *before = offered();
  BOOL clicked = MVSettingsClick(@"run:path-on");
  MVCheck(@"mac: with no command in the terminal it offers to add it, and nothing the app has by itself", [before isEqual:@"path-on"] && clicked && [asked.lastObject[@"do"] isEqual:@"run"] && [asked.lastObject[@"name"] isEqual:@"path-on"], before);
  hear(@{@"name": @"path-on",
         @"started": @YES,
         @"command": @"appdyno path"});
  NSButton *stop = (NSButton *)MVSettingsShown(@"run:path-on");
  BOOL runs = [stop.title isEqual:MVWord(@"Stop")];
  hear(@{@"name": @"path-on",
         @"code": @2,
         @"text": @"no change was made: the password dialog was dismissed\n"});
  BOOL tall = fits(&size);
  MVCheck(@"mac: a run that failed says why under its row, the window as tall as that", runs && says(@"It failed.") && says(@"the password dialog was dismissed") && tall, size);
  MVSettingsClick(@"details:path-on");
  tall = fits(&size);
  MVCheck(@"mac: and with its details put away the window is as low as before", tall && !says(@"the password dialog was dismissed"), size);
  hear(@{@"name": @"path-on",
         @"started": @YES,
         @"command": @"appdyno path"});
  hear(@{@"name": @"path-on",
         @"code": @0});
  MVCheck(@"mac: what a run came to stands while the pane does", says(@"On the PATH.") && [offered() isEqual:@"path-on"], offered());
  [NSFileManager.defaultManager createSymbolicLinkAtPath:link withDestinationPath:[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/appdyno/appdyno"] error:NULL];
  opened();
  NSString *after = offered();
  MVSettingsClick(@"run:path-off");
  MVCheck(@"mac: opened again with the command there, it offers to take it off, and that alone", [after isEqual:@"path-off"] && [asked.lastObject[@"name"] isEqual:@"path-off"] && !says(@"On the PATH."), after);
  MVMacSettings.link = nil;
  [NSFileManager.defaultManager removeItemAtPath:folder error:NULL];
}

void MVCheckSettingsMac(void) {
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  // what it runs alone: a page to connect a phone that another check left open asks on by its clock
  MVTapAsks(^(NSDictionary *message) {
    if ([message[@"do"] isEqual:@"run"]) [asked addObject:message];
  });
  [MVAppItems.shared setValue:nil forKey:@"hub"];
  opened();
  NSArray *alone = [MVSettings.shared.window.toolbar.items valueForKey:@"itemIdentifier"];
  BOOL none = ![alone containsObject:MVSettingsMac] && ![MVSettings.shared.pane isEqual:MVSettingsMac];
  MVHub *hub = MVOpenHub(NO);
  opened();
  NSArray *items = [MVSettings.shared.window.toolbar.items valueForKey:@"itemIdentifier"];
  MVCheck(@"mac: This Mac is a pane where the hub is, whose parent runs what it does, and not in a device's own window", none && [items.lastObject isEqual:MVSettingsMac] && [MVSettings.shared.window.title isEqual:MVWord(@"This Mac")], [items componentsJoinedByString:@", "]);
  checkPath(asked);
  char *helpers = strdup(getenv("APPDYNO_HELPERS") ?: "");
  unsetenv("APPDYNO_HELPERS");
  opened();
  NSString *npm = offered();
  NSMutableArray<NSString *> *ran = [NSMutableArray array], *cut = [NSMutableArray array];
  for (NSString *name in @[@"tools", @"update"]) {
    MVSettingsClick([@"run:" stringByAppendingString:name]);
    [ran addObject:asked.lastObject[@"name"] ?: @"none"];
  }
  MVCheck(@"mac: a copy run by npm gets its trace tools and updates itself there, and has no command to add", [npm isEqual:@"tools update"] && [ran isEqual:@[@"tools", @"update"]], [NSString stringWithFormat:@"%@; ran %@", npm, [ran componentsJoinedByString:@" "]]);
  for (int turkish = 0; turkish < 2; turkish++) {
    MVTestTurkish(turkish);
    NSView *page = opened();
    MVCutWords(page, page, cut);
  }
  MVTestTurkish(NO);
  MVCheck(@"mac: no word of it is cut, in either language", !cut.count, [cut componentsJoinedByString:@", "]);
  setenv("APPDYNO_HELPERS", helpers, 1);
  free(helpers);
  MVTapAsks(nil);
  [MVSettings.shared.window close];
  [MVSettings.shared setValue:nil forKey:@"window"];
  [MVSettings.shared showPane:MVSettingsGeneral];
  [hub.room.window orderOut:nil];
}
