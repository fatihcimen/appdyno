// Settings' General, Window and Text panes: each control a choice kept for every window of the app, or, for notices and other
// apps, the switch the parent keeps where every server on this Mac reads it.
#import "Choices.h"
#import "LogText.h"
#import "Place.h"
#import "SettingsParts.h"
#import "Updates.h"
#import "Words.h"

/// The menu bar's choices of where its devices open, by what is kept: in the hub, the default, or a window of their own.
static NSString *const kOpensInWindow = @"window";
/// The screenshots' pop-up: the Desktop, a folder chosen, Other….
static const NSInteger kDesktop = 0;

@implementation MVGeneralSettings {
  NSView *_view;
  NSButton *_byItself, *_checkNow, *_notices, *_otherApps, *_askFirst;
  NSPopUpButton *_opensIn;
}

- (NSView *)view {
  if (_view) return _view;
  _byItself = MVSettingsBox(@"Check for updates automatically", @"updatesByItself", self, @selector(byItself:));
  _byItself.enabled = MVInTheApp();
  NSTextField *updates = MVSettingsNote(MVInTheApp() ? @"Appdyno looks for a new release as it opens and once a day, and installs one only when you say so." : @"This copy is updated by appdyno update, in a terminal.");
  _checkNow = MVSettingsButton(@"Check Now", @"checkNow", self, @selector(checkNow:));
  _notices = MVSettingsBox(@"Notify when a device waits for you", @"noticesOn", self, @selector(notices:));
  NSTextField *notices = MVSettingsNote(@"A phone to unlock or trust, or an app's question to answer, is said in a notification even with Appdyno behind other windows.");
  _otherApps = MVSettingsBox(@"Use other apps", @"otherAppsOn", self, @selector(otherApps:));
  NSTextField *apps = MVSettingsNote(@"An AI may touch any app and the home screen. Turned off, it touches only the app it opened. If a client's entry lists the apps it may touch, that list decides instead. It can read every screen either way.");
  _askFirst = MVSettingsBox(@"Ask me before data is lost or a build runs", @"askFirstOn", self, @selector(askFirst:));
  NSTextField *asks = MVSettingsNote(@"Turned off, your agent goes ahead and says what it did.");
  _opensIn = MVSettingsPopUp(@[@"In the Hub", @"In Their Own Windows"], @"menuBarOpens", self, @selector(opensIn:));
  // a choice that cannot be made says why, where it said what it would do
  NSTextField *opens = MVSettingsNote(MVInTheApp() ? @"Where a device chosen from Appdyno's item in the menu bar opens." : @"This copy has no item in the menu bar. The Mac app has one.");
  NSTextField *follows = MVSettingsNote(@"Language and light or dark follow macOS.");
  _view = MVSettingsPage(@[@[MVSettingsName(@"Updates:"), _byItself], @[NSNull.null, updates], @[NSNull.null, _checkNow],
                           @[MVSettingsName(@"Notifications:"), _notices], @[NSNull.null, notices],
                           @[MVSettingsName(@"AI clients:"), _otherApps], @[NSNull.null, apps],
                           @[NSNull.null, _askFirst], @[NSNull.null, asks],
                           @[MVSettingsName(@"Open devices:"), _opensIn], @[NSNull.null, opens],
                           @[MVSettingsName(@"Appearance:"), follows]]);
  return _view;
}

- (void)refresh {
  [self view];
  MVSettingsTick(_byItself, MVUpdatesByItselfOn());
  _checkNow.enabled = MVAppItems.shared.canCheck;
  MVSettingsTick(_notices, MVSettings.shared.noticesOn);
  MVSettingsTick(_otherApps, MVSettings.shared.otherAppsOn);
  MVSettingsTick(_askFirst, MVSettings.shared.askFirstOn);
  // the menu bar's item is the app's: a copy run by npm has none
  _opensIn.enabled = MVInTheApp();
  [_opensIn selectItemAtIndex:[MVChoice(MVMenuOpensIn) isEqual:kOpensInWindow] ? 1 : 0];
}

- (void)byItself:(NSButton *)sender {
  MVSetUpdatesByItself(sender.state == NSControlStateValueOn);
}

- (void)checkNow:(id)sender {
  [MVAppItems.shared checkForUpdates:sender];
}

/// Asked of the parent, whose answer sets the box: until it comes, the box stands as it was clicked.
- (void)notices:(NSButton *)sender {
  MVEmit(@{@"op": @"hub", @"action": @"notices", @"on": @(sender.state == NSControlStateValueOn)});
}

/// As the notices' box: every server on this Mac reads it where the parent keeps it, one that runs already too.
- (void)otherApps:(NSButton *)sender {
  MVEmit(@{@"op": @"hub", @"action": @"otherApps", @"on": @(sender.state == NSControlStateValueOn)});
}

/// As the two above it.
- (void)askFirst:(NSButton *)sender {
  MVEmit(@{@"op": @"hub", @"action": @"askFirst", @"on": @(sender.state == NSControlStateValueOn)});
}

- (void)opensIn:(NSPopUpButton *)sender {
  MVSetChoice(MVMenuOpensIn, sender.indexOfSelectedItem == 1 ? kOpensInWindow : nil);
}

@end

@implementation MVWindowSettings {
  NSView *_view;
  NSButton *_frame, *_copies;
  NSPopUpButton *_folder;
}

- (NSView *)view {
  if (_view) return _view;
  _frame = MVSettingsBox(@"Show the device's frame", @"deviceFrame", self, @selector(frameShown:));
  NSTextField *frame = MVSettingsNote(@"Around the screen of every device's window, as View › Show Device Frame sets it.");
  _folder = MVSettingsPopUp(@[], @"screenshotFolder", self, @selector(folderChosen:));
  _copies = MVSettingsBox(@"Copy each one to the clipboard too", @"screenshotCopies", self, @selector(copies:));
  NSTextField *saves = MVSettingsNote(@"Save Screenshot, ⌘S, saves the device's screen to this folder.");
  _view = MVSettingsPage(@[@[MVSettingsName(@"Device frame:"), _frame], @[NSNull.null, frame],
                           @[MVSettingsName(@"Screenshots:"), _folder], @[NSNull.null, _copies], @[NSNull.null, saves]]);
  return _view;
}

/// The Desktop, the folder chosen where it is another, then Other…: as a Mac's own settings offer a folder.
- (void)fillFolders {
  [_folder removeAllItems];
  NSString *chosen = MVScreenshotFolder();
  NSString *desktop = [NSSearchPathForDirectoriesInDomains(NSDesktopDirectory, NSUserDomainMask, YES) firstObject];
  [_folder addItemWithTitle:MVWord(@"Desktop")];
  NSMutableArray<NSString *> *folders = [NSMutableArray arrayWithObject:desktop ?: @""];
  if (chosen && ![chosen isEqual:desktop]) {
    [_folder addItemWithTitle:[NSFileManager.defaultManager displayNameAtPath:chosen]];
    [folders addObject:chosen];
  }
  for (NSUInteger i = 0; i < folders.count; i++) {
    NSMenuItem *item = [_folder itemAtIndex:(NSInteger)i];
    item.representedObject = folders[i];
    item.toolTip = folders[i];
    NSImage *icon = [NSWorkspace.sharedWorkspace iconForFile:folders[i]];
    icon.size = NSMakeSize(16, 16);
    item.image = icon;
  }
  [_folder.menu addItem:NSMenuItem.separatorItem];
  [_folder addItemWithTitle:MVWord(@"Other…")];
  [_folder selectItemAtIndex:chosen && ![chosen isEqual:desktop] ? 1 : kDesktop];
}

- (void)refresh {
  [self view];
  MVSettingsTick(_frame, MVFrameShown());
  MVSettingsTick(_copies, MVScreenshotCopies());
  [self fillFolders];
}

- (void)frameShown:(NSButton *)sender {
  MVSetChoice(MVFrameShownKey, @(sender.state == NSControlStateValueOn));
}

- (void)copies:(NSButton *)sender {
  MVSetChoice(MVScreenshotCopiesKey, sender.state == NSControlStateValueOn ? @YES : nil);
}

- (void)folderChosen:(NSPopUpButton *)sender {
  NSString *folder = sender.selectedItem.representedObject;
  if (folder) return MVSetChoice(MVScreenshotFolderKey, sender.indexOfSelectedItem == kDesktop ? nil : folder);
  // Other…: a window kept behind for a test asks no panel, and stands as it was
  if (MVPlaceIsBehind()) return [self fillFolders];
  NSOpenPanel *panel = NSOpenPanel.openPanel;
  panel.canChooseDirectories = YES;
  panel.canChooseFiles = NO;
  panel.canCreateDirectories = YES;
  panel.prompt = MVWord(@"Choose");
  [panel beginSheetModalForWindow:sender.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK && panel.URL.path) MVSetChoice(MVScreenshotFolderKey, panel.URL.path);
                  [self fillFolders];
                }];
}

@end

@implementation MVTextSettings {
  NSView *_view;
  NSPopUpButton *_size;
  NSTextField *_sample;
}

- (NSView *)view {
  if (_view) return _view;
  _size = MVSettingsPopUp(@[@"Standard", @"Large", @"Larger"], @"paneTextSize", self, @selector(sizeChosen:));
  NSTextField *note = MVSettingsNote(@"For Logs, Network and Data, which macOS gives no text size of its own. Their rows grow with it, and long lines wrap to the pane.");
  _sample = [NSTextField wrappingLabelWithString:MVWord(@"10:42:07.318  Info  Loaded 24 items in 180 ms")];
  _sample.identifier = @"textSample";
  _sample.textColor = MVQuietColor();
  _sample.preferredMaxLayoutWidth = 320;
  [_sample.widthAnchor constraintEqualToConstant:320].active = YES;
  _view = MVSettingsPage(@[@[MVSettingsName(@"Text size:"), _size], @[NSNull.null, note], @[NSNull.null, _sample]]);
  return _view;
}

- (void)refresh {
  [self view];
  [_size selectItemAtIndex:MVPaneTextChosen()];
  // the Logs pane's own size, as the size chosen grows it
  _sample.font = MVPaneMono(MVLogFontSize, NSFontWeightRegular);
}

- (void)sizeChosen:(NSPopUpButton *)sender {
  MVSetPaneText((MVPaneText)sender.indexOfSelectedItem);
}

@end
