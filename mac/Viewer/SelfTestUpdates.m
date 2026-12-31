// About, Check for Updates and Settings, in the menu of every window, and what a look for a release says on the hub's.
#import "HubParts.h"
#import "SelfTest.h"
#import "Settings.h"
#import "Toast.h"
#import "Updates.h"
#import "Words.h"

static NSMenuItem *_Nullable itemTitled(NSMenu *menu, NSString *english) {
  for (NSMenuItem *item in menu.itemArray)
    if ([item.title isEqual:MVWord(english)]) return item;
  return nil;
}

static void checkWords(void) {
  NSDictionary *offer = MVUpdateWords(@"installed: 1.2.0, installed by the app, at /A\nlatest: 1.3.1\nwould download https://x/A.dmg, verify it, then replace this app; nothing was changed");
  MVCheck(@"updates: a newer release is offered by its version, with the one installed", [offer[@"offer"] isEqual:@"1.3.1"] && [offer[@"text"] containsString:@"1.2.0"], offer.description);
  NSDictionary *npm = MVUpdateWords(@"installed: 1.3.0, installed by npm, at /B\nlatest: 1.3.1\nwould verify appdyno@1.3.1, then upgrade it with npm; nothing was changed");
  MVCheck(@"updates: and so by npm", [npm[@"offer"] isEqual:@"1.3.1"], npm.description);
  NSDictionary *latest = MVUpdateWords(@"installed: 1.3.1, installed by the app, at /A\nlatest: 1.3.1\nnothing to do: 1.3.1 is the latest release");
  MVCheck(@"updates: the latest says it is up to date, by its version", !latest[@"offer"] && [latest[@"title"] isEqual:MVWord(@"You're up to date")] && [latest[@"text"] containsString:@"1.3.1"], latest.description);
  NSDictionary *moved = MVUpdateWords(@"installed: 1.3.0, an app not yet in Applications, at /Volumes/Appdyno\nlatest: 1.3.1\nwould refuse: appdyno here is an app not yet in Applications (UNSUPPORTED)\n  drag Appdyno to Applications, and open it from there");
  MVCheck(@"updates: an app run from its disk image says why it cannot update, and what to do", !moved[@"offer"] && [moved[@"text"] containsString:MVCapitalized(MVSentence(@"drag Appdyno to Applications, and open it from there"))], moved.description);
  // what it met is a word of the system's, behind Show Details: a person reads what to do
  NSDictionary *offline = MVUpdateWords(@"asking for https://github.com: ENOTFOUND");
  MVCheck(@"updates: a look that failed says so in a person's words, with what it met behind Show Details", !offline[@"offer"] && [offline[@"title"] isEqual:MVWord(@"Updates could not be checked")] && [offline[@"text"] isEqual:MVWord(@"Appdyno could not reach its releases. Try again once this Mac is online.")] && [offline[@"details"] containsString:@"ENOTFOUND"], offline.description);
  NSString *said = @"appdyno: 1.3.1 did not pass its checks (CHECK_FAILED)\n  nothing was changed: wait for a release that passes, or download one by hand";
  NSDictionary *failed = MVUpdateFailed(said);
  NSString *advice = [MVCapitalized(MVSentence(@"nothing was changed: wait for a release that passes, or download one by hand")) stringByAppendingString:@"."];
  MVCheck(@"updates: an install that failed says the command's own advice, its line and code behind Show Details", [failed[@"title"] isEqual:MVWord(@"The update did not finish")] && [failed[@"text"] isEqual:advice] && ![failed[@"text"] containsString:@"CHECK_FAILED"] && [failed[@"details"] isEqual:said], failed.description);
  MVTestTurkish(YES);
  NSString *turkish = MVUpdateFailed(said)[@"text"];
  MVTestTurkish(NO);
  MVCheck(@"updates: and in Turkish where the Mac speaks it", [turkish isEqual:@"Hiçbir şey değişmedi: denetimden geçen bir sürümü bekleyin ya da birini elle indirin."], turkish);
}

/// A line of `view` says `words`, whole.
static BOOL says(NSView *_Nullable view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:words]) return YES;
  for (NSView *sub in view.subviews)
    if (says(sub, words)) return YES;
  return NO;
}

/// What a look or an install waits in on the hub's window.
static MVToastView *_Nullable waitOn(NSWindow *window) {
  MVToastView *toast = MVToastOf(window);
  return [toast.identifier isEqual:@"updateWait"] ? toast : nil;
}

static void checkMenu(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMenu *app = MVHubMenu(hub).itemArray.firstObject.submenu;
  NSMenuItem *about = itemTitled(app, @"About Appdyno"), *check = itemTitled(app, @"Check for Updates…"), *settings = itemTitled(app, @"Settings…");
  NSMenuItem *hide = itemTitled(app, @"Hide Appdyno"), *others = itemTitled(app, @"Hide Others"), *quit = itemTitled(app, @"Quit Appdyno");
  BOOL own = about.target == MVAppItems.shared && check.target == MVAppItems.shared && settings.target == MVAppItems.shared;
  MVCheck(@"menu: the app's menu has About, Check for Updates and Settings, as a Mac app's has", own && [settings.keyEquivalent isEqual:@","] && itemTitled(app, @"Show All") && itemTitled(app, @"Services").submenu, [[app.itemArray valueForKey:@"title"] componentsJoinedByString:@"|"]);
  NSMenu *window = MVMainMenu(nil).itemArray.firstObject.submenu;
  BOOL same = itemTitled(window, @"About Appdyno").target == MVAppItems.shared && itemTitled(window, @"Check for Updates…").target == MVAppItems.shared && itemTitled(window, @"Settings…").target == MVAppItems.shared;
  MVCheck(@"menu: a device's own window has the same About, Check for Updates and Settings", same, [[window.itemArray valueForKey:@"title"] componentsJoinedByString:@"|"]);
  MVCheck(@"menu: and the system's own, by their keys", [hide.keyEquivalent isEqual:@"h"] && others.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagOption) && [quit.keyEquivalent isEqual:@"q"], nil);
  setenv("APPDYNO_VERSION", "9.8.7", 1);
  NSDictionary *options = MVAboutOptions();
  MVCheck(@"about: it says the version, and how this copy is updated", [options[NSAboutPanelOptionApplicationVersion] isEqual:@"9.8.7"] && [[options[NSAboutPanelOptionCredits] string] isEqual:MVWord(@"Updated by appdyno update, from npm.")], options.description);
}

static void checkHub(void) {
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    [asked addObject:message];
  });
  [MVAppItems.shared checkForUpdates:nil];
  MVCheck(@"updates: by npm, the hub's window asks the hub to look", [asked.lastObject[@"do"] isEqual:@"update"], asked.description);
  MVToastView *wait = waitOn(window);
  NSProgressIndicator *spin = wait.wait.indicator;
  MVCheck(@"updates: a look asked for waits under the hub's toolbar, a spinner by its words, with no sheet in the way", [wait.words isEqual:MVWord(@"Checking for updates…")] && spin.style == NSProgressIndicatorStyleSpinning && spin.indeterminate && !wait.ends && !window.attachedSheet, wait.words);
  wait.wait.since = [NSDate dateWithTimeIntervalSinceNow:-12];
  MVCheck(@"updates: and says how long it has waited, past 3 s", [wait.wait.elapsed isEqual:MVFormat(@"%@ s", @[@"12"])], wait.wait.elapsed);
  [hub showClients:@{@"update": @"installed: 1.3.0, installed by npm, at /B\nlatest: 1.3.1\nwould verify appdyno@1.3.1, then upgrade it with npm; nothing was changed"}];
  MVPump(0.2);
  NSButton *first = MVFindControl(window.attachedSheet.contentView, @"updateFirst");
  MVCheck(@"updates: what it found stands on the window, with nothing to install where the app is not", window.attachedSheet && [first.title isEqual:MVWord(@"OK")], first.title);
  MVCheck(@"updates: and the wait ends as it comes", wait.gone && !waitOn(window), nil);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  [hub showUpdate:MVUpdateWords(@"asking for https://github.com: ENOTFOUND")];
  MVPump(0.2);
  NSButton *details = MVFindControl(window.attachedSheet.contentView, @"updateDetails");
  NSView *raw = MVViewNamed(window.attachedSheet.contentView, @"updateDetailsText");
  BOOL tucked = raw.hiddenOrHasHiddenAncestor;
  [details performClick:nil];
  MVPump(0.1);
  MVCheck(@"updates: a look that failed says why on the hub in a person's words, and Show Details shows what the command said", tucked && !raw.hiddenOrHasHiddenAncestor && [[(NSTextView *)raw string] containsString:@"ENOTFOUND"] && [details.title isEqual:MVWord(@"Hide Details")], details.title);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  // run from the app: its process looks, the window shows its offer, and the person's yes goes back to it
  setenv("APPDYNO_HELPERS", "/Applications/Appdyno.app/Contents/Helpers", 1);
  NSUInteger told = MVToldApp().count;
  [MVAppItems.shared checkForUpdates:nil];
  MVCheck(@"updates: from the app, the app's own process is asked", [MVToldApp().lastObject[0] isEqual:MVUpdateCheck] && MVToldApp().count == told + 1, nil);
  BOOL none = !waitOn(window);
  // what the app's process says as it begins a look it will answer here
  [hub updateBusy:nil];
  MVCheck(@"updates: from the app, the window waits once the app's process says it began, as only it knows it answers here", none && [waitOn(window).words isEqual:MVWord(@"Checking for updates…")], nil);
  [hub showUpdate:MVUpdateWords(@"installed: 1.3.0, installed by the app, at /A\nlatest: 1.3.1\nwould download https://x/A.dmg, verify it, then replace this app; nothing was changed")];
  MVPump(0.2);
  first = MVFindControl(window.attachedSheet.contentView, @"updateFirst");
  MVCheck(@"updates: an offer stands on the hub's window, to install and restart", [first.title isEqual:MVWord(@"Install and Restart")], first.title);
  [first performClick:nil];
  MVPump(0.3);
  NSArray *install = MVToldApp().lastObject;
  MVCheck(@"updates: and the person's yes goes to the app, for that version", !window.attachedSheet && [install[0] isEqual:MVUpdateInstall] && [install[1][@"version"] isEqual:@"1.3.1"], [install description]);
  wait = waitOn(window);
  [hub updateBusy:@"1.3.1"];
  MVCheck(@"updates: the install waits on the hub from the click, by its version, and the app's word that it began is the same wait", [wait.words isEqual:MVFormat(@"Installing Appdyno %@…", @[@"1.3.1"])] && waitOn(window) == wait && !wait.gone, wait.words);
  [hub showUpdate:MVUpdateFailed(@"appdyno: 1.3.1 did not pass its checks (CHECK_FAILED)\n  nothing was changed: wait for a release that passes, or download one by hand")];
  MVPump(0.2);
  NSView *sheet = window.attachedSheet.contentView;
  MVCheck(@"updates: an install that did not finish ends the wait and says so on the hub, its details a click away", wait.gone && says(sheet, MVWord(@"The update did not finish")) && MVFindControl(sheet, @"updateDetails") && [MVFindControl(sheet, @"updateFirst").title isEqual:MVWord(@"OK")], nil);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVCheck(@"about: from the app, it says a look is made daily", [[MVAboutOptions()[NSAboutPanelOptionCredits] string] isEqual:MVWord(@"Updated from appdyno's signed releases on GitHub, looked for as it opens and once a day.")], nil);
  [MVSettings.shared show];
  [MVSettings.shared showPane:@"general"];
  NSButton *byItself = MVFindControl(MVSettings.shared.window.contentView, @"updatesByItself");
  NSView *content = MVSettings.shared.window.contentView;
  [MVSettings.shared.window layoutIfNeeded];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  MVCutWords(content, content, cut);
  MVCheck(@"settings: its window keeps its width, and its words stand whole", NSWidth(content.frame) >= 400 && !cut.count, [NSString stringWithFormat:@"%.0f wide; %@", NSWidth(content.frame), [cut componentsJoinedByString:@"; "]]);
  [byItself performClick:nil];
  MVCheck(@"settings: the switch turns the daily look off, and About says so", byItself.enabled && !MVUpdatesByItselfOn() && [[MVAboutOptions()[NSAboutPanelOptionCredits] string] isEqual:MVWord(@"Updated from appdyno's signed releases on GitHub, looked for when you ask.")], [NSString stringWithFormat:@"enabled %d, state %ld, on %d; %@", byItself.enabled, (long)byItself.state, MVUpdatesByItselfOn(), [MVAboutOptions()[NSAboutPanelOptionCredits] string]]);
  [byItself performClick:nil];
  [MVSettings.shared.window close];
  unsetenv("APPDYNO_HELPERS");
  MVTapAsks(nil);
}

void MVCheckUpdates(void) {
  checkWords();
  checkMenu();
  checkHub();
}
