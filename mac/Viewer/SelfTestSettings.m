// Settings' window: its toolbar of panes by real clicks, each titled and reopened, and each choice of General, Window and
// Text changing what it names, by a real click on its box or a choice of its pop-up, in this window and in a device's.
// Its Figma pane is SelfTestSettingsFigma.m's.
#import "Choices.h"
#import "HubParts.h"
#import "Poke.h"
#import "SelfTest.h"
#import "SettingsParts.h"
#import "Updates.h"
#import "Words.h"

NSView *_Nullable MVSettingsShown(NSString *name) {
  return MVViewNamed(MVSettings.shared.window.contentView, name);
}

BOOL MVSettingsClick(NSString *name) {
  NSWindow *window = MVSettings.shared.window;
  NSDictionary *answer = MVClickControl(window, MVSettingsShown(name), name);
  MVPump(0.05);
  return [answer[@"found"] boolValue] && [answer[@"isIt"] boolValue];
}

/// A pop-up's choice, as a click on its menu's item makes it: a real click opens a menu this test cannot choose in.
static void choose(NSString *name, NSInteger index) {
  NSPopUpButton *popUp = (NSPopUpButton *)MVSettingsShown(name);
  [popUp selectItemAtIndex:index];
  [popUp sendAction:popUp.action to:popUp.target];
}

/// Where the toolbar draws an item: a view of its own, which holds the item it draws.
static NSView *_Nullable drawnItem(NSView *view, NSString *identifier) {
  id item = [view respondsToSelector:NSSelectorFromString(@"item")] ? [view valueForKey:@"item"] : nil;
  if ([item isKindOfClass:NSToolbarItem.class] && [[(NSToolbarItem *)item itemIdentifier] isEqual:identifier]) return view;
  for (NSView *child in view.subviews) {
    NSView *found = drawnItem(child, identifier);
    if (found) return found;
  }
  return nil;
}

/// The names beside a check box that do not stand in the middle of its height, as its own words do.
static void unevenIn(NSView *page, NSMutableArray<NSString *> *uneven) {
  if (![page isKindOfClass:NSGridView.class]) {
    for (NSView *part in page.subviews) unevenIn(part, uneven);
    return;
  }
  NSGridView *grid = (NSGridView *)page;
  for (NSInteger at = 0; at < grid.numberOfRows; at++) {
    NSView *name = [grid cellAtColumnIndex:0 rowIndex:at].contentView, *box = [grid cellAtColumnIndex:1 rowIndex:at].contentView;
    if (![name isKindOfClass:NSTextField.class] || ![box isKindOfClass:NSButton.class] || !((NSButton *)box).title.length || NSHeight(name.frame) > NSHeight(box.frame) + 4) continue;
    double off = NSMidY(name.frame) - NSMidY(box.frame);
    if (fabs(off) > 0.6) [uneven addObject:[NSString stringWithFormat:@"%@ %.1f", ((NSTextField *)name).stringValue, off]];
  }
}

/// Each pane by a real click on its toolbar item: the window titled by it, as tall as it and its top where it stood, its
/// own controls in it, and no word of it cut.
static void checkPanes(void) {
  MVSettings *settings = MVSettings.shared;
  [settings show];
  NSWindow *window = settings.window;
  NSArray *items = [window.toolbar.items valueForKey:@"itemIdentifier"];
  MVCheck(@"settings: a toolbar of its panes, General, Window, Text and Figma, as a Mac's own settings have", [items isEqual:@[MVSettingsGeneral, MVSettingsWindow, MVSettingsText, MVSettingsFigma]] && window.toolbarStyle == NSWindowToolbarStylePreference && !(window.styleMask & NSWindowStyleMaskResizable), [items componentsJoinedByString:@", "]);
  NSDictionary<NSString *, NSArray<NSString *> *> *panes = @{MVSettingsGeneral: @[@"General", @"updatesByItself"],
                                                             MVSettingsWindow: @[@"Window", @"deviceFrame"],
                                                             MVSettingsText: @[@"Text", @"paneTextSize"],
                                                             MVSettingsFigma: @[@"Figma", @"figmaToken"]};
  NSMutableArray<NSString *> *wrong = [NSMutableArray array], *uneven = [NSMutableArray array];
  for (NSString *pane in @[MVSettingsWindow, MVSettingsText, MVSettingsFigma, MVSettingsGeneral]) {
    double top = NSMaxY(window.frame);
    NSView *drawn = drawnItem(window.contentView.superview, pane);
    NSDictionary *answer = MVClickControl(window, drawn, pane);
    MVPump(0.1);
    NSMutableArray<NSString *> *cut = [NSMutableArray array];
    MVCutWords(window.contentView, window.contentView, cut);
    unevenIn(window.contentView, uneven);
    BOOL stands = [settings.pane isEqual:pane] && [window.title isEqual:MVWord(panes[pane][0])] && [window.toolbar.selectedItemIdentifier isEqual:pane] && MVSettingsShown(panes[pane][1]) && fabs(NSMaxY(window.frame) - top) < 1 && fabs(NSHeight(window.contentView.frame) - window.contentView.fittingSize.height) < 1;
    if (!stands || cut.count) [wrong addObject:[NSString stringWithFormat:@"%@: found %@ under %@, title %@, %.0f tall for %.0f; cut %@", pane, answer[@"found"], answer[@"under"], window.title, NSHeight(window.contentView.frame), window.contentView.fittingSize.height, [cut componentsJoinedByString:@"; "]]];
  }
  MVCheck(@"settings: a box's name stands on the line of the box's own words", !uneven.count, [uneven componentsJoinedByString:@", "]);
  MVCheck(@"settings: each pane by a real click on its item, the window titled by it and as tall as it, its top where it stood, no word cut", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  [settings showPane:MVSettingsText];
  [window close];
  [settings show];
  MVCheck(@"settings: it opens again on the pane shown last", [settings.pane isEqual:MVSettingsText] && [window.title isEqual:MVWord(@"Text")] && window.isVisible, settings.pane);
  [settings showPane:@"none"];
  MVCheck(@"settings: a pane it has not stays as it was", [settings.pane isEqual:MVSettingsText], settings.pane);
}

/// The words a view and those in it show.
static NSString *wordsUnder(NSView *view) {
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  if ([view isKindOfClass:NSTextField.class] && !view.hiddenOrHasHiddenAncestor) [words addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) [words addObject:wordsUnder(sub)];
  return [words componentsJoinedByString:@"|"];
}

/// The question before what cannot be brought back: off, asked of the parent by a real click, and as the parent answers.
static void checkAskFirst(void) {
  MVSettings *settings = MVSettings.shared;
  NSButton *box = (NSButton *)MVSettingsShown(@"askFirstOn");
  BOOL off = box && box.state == NSControlStateValueOff && !settings.askFirstOn;
  NSMutableArray<NSNumber *> *turned = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"action"] isEqual:@"askFirst"]) [turned addObject:message[@"on"] ?: @2];
  });
  BOOL turns = MVSettingsClick(@"askFirstOn");
  MVSettingsHeard(@{@"op": @"hub",
                    @"askFirst": @YES});
  BOOL kept = settings.askFirstOn && box.state == NSControlStateValueOn && settings.otherAppsOn;
  MVSettingsClick(@"askFirstOn");
  MVSettingsHeard(@{@"op": @"hub",
                    @"askFirst": @NO});
  MVCheck(@"general: an agent asks first only once a real click turns that on, which asks the parent and stands as it answers", off && turns && kept && [turned isEqual:@[@YES, @NO]] && box.state == NSControlStateValueOff, turned.description);
}

/// General: updates, notices, and where the menu bar's item opens a device, which the hub's window takes from it.
static void checkGeneral(void) {
  MVSettings *settings = MVSettings.shared;
  [settings showPane:MVSettingsGeneral];
  BOOL wasOn = MVUpdatesByItselfOn();
  BOOL clicked = MVSettingsClick(@"updatesByItself");
  MVCheck(@"general: a real click on Check for updates automatically turns the daily look off", clicked && MVUpdatesByItselfOn() == !wasOn && ((NSButton *)MVSettingsShown(@"updatesByItself")).state == (wasOn ? NSControlStateValueOff : NSControlStateValueOn), nil);
  MVSettingsClick(@"updatesByItself");
  NSButton *apps = (NSButton *)MVSettingsShown(@"otherAppsOn");
  BOOL free = apps.state == NSControlStateValueOn && settings.otherAppsOn;
  NSMutableArray<NSNumber *> *turned = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"action"] isEqual:@"otherApps"]) [turned addObject:message[@"on"] ?: @2];
  });
  BOOL turns = MVSettingsClick(@"otherAppsOn");
  MVSettingsHeard(@{@"op": @"hub",
                    @"otherApps": @NO});
  BOOL kept = !settings.otherAppsOn && apps.state == NSControlStateValueOff && settings.noticesOn;
  MVSettingsClick(@"otherAppsOn");
  MVSettingsHeard(@{@"op": @"hub",
                    @"otherApps": @YES});
  MVCheck(@"general: Use other apps is on until a real click turns it off, asks the parent, and stands as it answers", free && turns && kept && [turned isEqual:@[@NO, @YES]] && apps.state == NSControlStateValueOn, turned.description);
  checkAskFirst();
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"action"] isEqual:@"notices"]) [said addObject:message];
  });
  NSButton *notices = (NSButton *)MVSettingsShown(@"noticesOn");
  BOOL on = notices.state == NSControlStateValueOn;
  clicked = MVSettingsClick(@"noticesOn");
  BOOL asked = [said.lastObject isEqual:@{@"op": @"hub",
                                          @"action": @"notices",
                                          @"on": @NO}];
  // as the parent answers, where every server on this Mac reads it
  MVSettingsHeard(@{@"op": @"hub",
                    @"notices": @NO});
  BOOL off = !settings.noticesOn && notices.state == NSControlStateValueOff;
  MVSettingsClick(@"noticesOn");
  MVSettingsHeard(@{@"op": @"hub",
                    @"notices": @YES});
  MVCheck(@"general: Notify when a device waits for you, by a real click, asks the parent, and stands as it answers", on && clicked && asked && off && notices.state == NSControlStateValueOn && [said.lastObject[@"on"] isEqual:@YES], said.description);
  MVTapEmits(nil);
  NSMenu *app = MVHubMenu(MVOpenHub(NO)).itemArray.firstObject.submenu;
  MVCheck(@"general: and the hub's app menu has the switch no more", [app.itemArray indexOfObjectPassingTest:^BOOL(NSMenuItem *one, __unused NSUInteger i, __unused BOOL *stop) {
                                                                       return [one.identifier isEqual:@"notices"];
                                                                     }] == NSNotFound,
          [[app.itemArray valueForKey:@"title"] componentsJoinedByString:@"|"]);
  NSPopUpButton *opens = (NSPopUpButton *)MVSettingsShown(@"menuBarOpens");
  BOOL hubFirst = opens.indexOfSelectedItem == 0 && !MVChoice(MVMenuOpensIn);
  choose(@"menuBarOpens", 1);
  BOOL own = [MVChoice(MVMenuOpensIn) isEqual:@"window"];
  choose(@"menuBarOpens", 0);
  MVCheck(@"general: the menu bar's devices open in the hub unless a person chooses their own windows", opens.enabled && hubFirst && own && !MVChoice(MVMenuOpensIn), nil);
  // what the menu bar's item says to the hub's window: a device listed after it was asked for is chosen as it comes
  MVHub *hub = MVOpenHub(NO);
  NSDictionary *first = @{@"id": @"SIM-A", @"serial": @"SIM-A", @"kind": @"simulator", @"state": @"running", @"name": @"iPhone 16"};
  NSDictionary *device = @{@"id": @"SIM-W", @"serial": @"SIM-W", @"kind": @"simulator", @"state": @"running", @"name": @"iPhone 17"};
  [hub show:@{@"devices": @[]}];
  [MVAppItems.shared heardMenuBar:MVHubShowDevice info:@{@"serial": @"SIM-W"}];
  [MVAppItems.shared heardMenuBar:MVHubShowDevice info:@{@"serial": @[@"not a serial"]}];
  // the first that runs is the one a hub shows by itself
  [hub show:@{@"devices": @[first, device]}];
  BOOL chosen = [hub.chosenSerial isEqual:@"SIM-W"];
  [settings.window close];
  [MVAppItems.shared heardMenuBar:MVHubShowSettings info:@{}];
  MVCheck(@"general: the hub's window chooses the device the menu bar's item asked for once it lists it, and shows Settings when asked", chosen && settings.window.isVisible, hub.chosenSerial);
  // New Emulator… there: its sheet, once, though the app says it again to a window it has just opened
  NSWindow *window = [hub valueForKey:@"_window"];
  for (int again = 0; again < 2; again++) [MVAppItems.shared heardMenuBar:MVHubNewEmulator info:@{}];
  MVPumpUntil(1, ^BOOL {
    return window.attachedSheet != nil;
  });
  NSWindow *sheet = window.attachedSheet;
  NSString *asks = sheet ? wordsUnder(sheet.contentView) : @"no sheet";
  if (sheet) [window endSheet:sheet returnCode:NSModalResponseCancel];
  MVPump(0.2);
  MVCheck(@"general: the menu bar's New Emulator… opens the hub's sheet for one, and only one", sheet && [asks containsString:@"Emulator"] && !window.attachedSheet, asks);
  [hub.room.window orderOut:nil];
}

/// Window: the frame in every window, the View menu's item bound to the same choice, and where ⌘S saves and whether it
/// copies, as a device's window sends it.
static void checkWindow(void) {
  MVSettings *settings = MVSettings.shared;
  [settings showPane:MVSettingsWindow];
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"settings",
                      @"look": @{@"frame": @{@"platform": @"ios"}, @"controls": @[@"home"]}}];
  [window setPicture:CGSizeMake(1206, 2622)];
  MVFrameView *frame = [window valueForKey:@"_frame"];
  BOOL framed = frame.showsFrame && MVFrameShown();
  BOOL clicked = MVSettingsClick(@"deviceFrame");
  BOOL off = !MVFrameShown() && !frame.showsFrame;
  // the View menu's item, from the device's own window: Settings follows it
  [window perform:@"frame"];
  BOOL back = MVFrameShown() && frame.showsFrame && ((NSButton *)MVSettingsShown(@"deviceFrame")).state == NSControlStateValueOn;
  MVCheck(@"window: a real click on Show the device's frame takes it from every window, and View › Show Device Frame is the same choice", framed && clicked && off && back, nil);
  // as another of the app's processes says it: a window here follows
  MVChoiceHeard(@{@"key": MVFrameShownKey,
                  @"value": @NO,
                  @"pid": @(getpid() + 1)});
  BOOL heard = !frame.showsFrame;
  MVChoiceHeard(@{@"key": MVFrameShownKey,
                  @"value": @YES,
                  @"pid": @{@"not": @"a pid"}});
  MVChoiceHeard(@{@"key": MVFrameShownKey,
                  @"value": @YES,
                  @"pid": @(getpid() + 1)});
  MVCheck(@"window: another process's change reaches the window here, and a note of no process changes nothing", heard && frame.showsFrame, nil);
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"name"] isEqual:@"screenshot"]) [sent addObject:message];
  });
  [window perform:@"screenshot"];
  clicked = MVSettingsClick(@"screenshotCopies");
  [window perform:@"screenshot"];
  MVSettingsClick(@"screenshotCopies");
  [window perform:@"screenshot"];
  MVCheck(@"window: ⌘S saves to the Desktop, and copies as well only while Copy each one to the clipboard too is ticked by a real click", clicked && sent.count == 3 && !sent[0][@"copy"] && !sent[0][@"folder"] && [sent[1][@"copy"] isEqual:@YES] && !sent[2][@"copy"], sent.description);
  // a folder as Other…'s panel gives it: a window kept behind asks no panel
  NSString *folder = [NSTemporaryDirectory() stringByAppendingPathComponent:@"Appdyno Shots"];
  [NSFileManager.defaultManager createDirectoryAtPath:folder withIntermediateDirectories:YES attributes:nil error:NULL];
  MVSetChoice(MVScreenshotFolderKey, folder);
  NSPopUpButton *folders = (NSPopUpButton *)MVSettingsShown(@"screenshotFolder");
  BOOL listed = folders.indexOfSelectedItem == 1 && [folders.selectedItem.title isEqual:@"Appdyno Shots"] && [folders.lastItem.title isEqual:MVWord(@"Other…")];
  [sent removeAllObjects];
  [window perform:@"screenshot"];
  choose(@"screenshotFolder", folders.numberOfItems - 1);
  BOOL stood = [MVScreenshotFolder() isEqual:folder] && folders.indexOfSelectedItem == 1;
  choose(@"screenshotFolder", 0);
  [window perform:@"screenshot"];
  MVCheck(@"window: the folder chosen is listed and chosen, sent with ⌘S, kept as Other… asks nothing, and the Desktop chosen again sends none", listed && stood && [sent.firstObject[@"folder"] isEqual:folder] && sent.count == 2 && !sent[1][@"folder"] && !MVChoice(MVScreenshotFolderKey), sent.description);
  MVTapEmits(nil);
  [NSFileManager.defaultManager removeItemAtPath:folder error:NULL];
  [window.nsWindow orderOut:nil];
}

/// What General says of a choice it does not take, and of two the Mac makes for every app: in the app, then in a copy run
/// by npm, which has no item in the menu bar and only dimmed the choice.
static void checkNotes(void) {
  NSString *where = MVWord(@"Where a device chosen from Appdyno's item in the menu bar opens."), *none = MVWord(@"This copy has no item in the menu bar. The Mac app has one."), *follows = MVWord(@"Language and light or dark follow macOS.");
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  char *helpers = strdup(getenv("APPDYNO_HELPERS") ?: "");
  for (int run = 0; run < 2; run++) {
    if (run) unsetenv("APPDYNO_HELPERS");
    [MVSettings.shared.window close];
    [MVSettings.shared setValue:nil forKey:@"window"];
    [MVSettings.shared showPane:MVSettingsGeneral];
    [MVSettings.shared show];
    [said addObject:wordsUnder(MVSettings.shared.window.contentView)];
  }
  setenv("APPDYNO_HELPERS", helpers, 1);
  free(helpers);
  [MVSettings.shared.window close];
  [MVSettings.shared setValue:nil forKey:@"window"];
  [MVSettings.shared show];
  MVCheck(@"general: a copy with no item in the menu bar says so, under the choice it dims, and the app says what the choice does", [said[0] containsString:where] && ![said[0] containsString:none] && [said[1] containsString:none] && ![said[1] containsString:where], said.description);
  NSString *lists = MVTurkish() ? @"o liste geçerlidir" : @"that list decides instead";
  MVCheck(@"general: under Use other apps it says that a client's own list of apps goes before the switch", [said[0] containsString:lists] && [said[1] containsString:lists], said[0]);
  MVCheck(@"general: says that language and light or dark are the Mac's", [said[0] containsString:follows] && [said[1] containsString:follows], said[0]);
}

/// Text: the size chosen grows the dense panes' fonts, and is said to them.
static void checkText(void) {
  [MVSettings.shared showPane:MVSettingsText];
  __block NSUInteger told = 0;
  id heard = [NSNotificationCenter.defaultCenter addObserverForName:MVPaneFontsChanged
                                                             object:nil
                                                              queue:nil
                                                         usingBlock:^(__unused NSNotification *note) {
                                                           told++;
                                                         }];
  NSTextField *sample = (NSTextField *)MVSettingsShown(@"textSample");
  double small = sample.font.pointSize;
  NSArray *named = [(NSPopUpButton *)MVSettingsShown(@"paneTextSize") itemTitles], *hoped = @[@"Standard", @"Large", @"Larger"];
  MVCheck(@"text: the size the panes open with is the standard one, not a small one", [named isEqual:hoped], [named componentsJoinedByString:@", "]);
  choose(@"paneTextSize", MVPaneTextLarge);
  double large = sample.font.pointSize;
  BOOL chosen = MVPaneTextChosen() == MVPaneTextLarge && MVPaneTextScale() == 2;
  choose(@"paneTextSize", MVPaneTextSmall);
  [NSNotificationCenter.defaultCenter removeObserver:heard];
  MVCheck(@"text: Larger doubles the dense panes' text, said to them, and Standard is their own size again, kept as no choice", chosen && fabs(large - 2 * small) < 0.01 && told == 2 && !MVChoice(MVPaneTextKey), [NSString stringWithFormat:@"%.1f to %.1f, told %lu", small, large, (unsigned long)told]);
}

/// The panes in Turkish, whose words are the longer: each made anew, as the language is one a window opens in.
static void checkFitsTurkish(void) {
  MVSettings *settings = MVSettings.shared;
  NSString *last = settings.pane;
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  MVTestTurkish(YES);
  [settings.window close];
  [settings setValue:nil forKey:@"window"];
  [settings show];
  for (NSString *pane in @[MVSettingsWindow, MVSettingsText, MVSettingsFigma, MVSettingsGeneral]) {
    [settings showPane:pane];
    MVPump(0.1);
    MVCutWords(settings.window.contentView, settings.window.contentView, cut);
  }
  MVTestTurkish(NO);
  [settings.window close];
  [settings setValue:nil forKey:@"window"];
  [settings showPane:last];
  [settings show];
  MVCheck(@"settings: no word of a pane is cut in Turkish", !cut.count, [cut componentsJoinedByString:@" | "]);
}

/// What the hub says of a screenshot and of Figma's token, in Turkish as the window's table finds it: each by its own row,
/// none by a shorter one tried before it.
static void checkTurkish(void) {
  NSDictionary<NSString *, NSString *> *said = @{
    @"Saved to Shots": @"Shots klasörüne kaydedildi",
    @"Saved to Shots and copied": @"Shots klasörüne kaydedildi ve kopyalandı",
    @"Figma refused the saved token (401): it is expired, revoked or no token": @"Figma kayıtlı token'ı reddetti (401): süresi dolmuş, iptal edilmiş ya da token değil",
    @"Figma has no such file for this token, \"Not found\"": @"Figma'da bu token için böyle bir dosya yok, \"Not found\"",
  };
  MVTestTurkish(YES);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *english in said)
    if (![MVWord(english) isEqual:said[english]]) [wrong addObject:[NSString stringWithFormat:@"%@ → %@", english, MVWord(english)]];
  MVTestTurkish(NO);
  MVCheck(@"settings: where a screenshot went and what Figma answered are said in Turkish each by its own row", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

void MVCheckSettings(void) {
  // as the app runs it: its updates are its own process's, and its menu bar's item is there
  setenv("APPDYNO_HELPERS", "/Applications/Appdyno.app/Contents/Helpers", 1);
  [MVSettings.shared.window close];
  [MVSettings.shared setValue:nil forKey:@"window"];
  // as a device's own window has it: with the hub's comes one pane more, SelfTestSettingsMac.m's
  [MVAppItems.shared setValue:nil forKey:@"hub"];
  checkPanes();
  checkFitsTurkish();
  checkGeneral();
  checkNotes();
  checkWindow();
  checkText();
  checkTurkish();
  MVCheckSettingsFigma();
  MVCheckSettingsMac();
  [MVSettings.shared.window close];
  unsetenv("APPDYNO_HELPERS");
}
