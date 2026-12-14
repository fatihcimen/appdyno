// Each surface a person meets in the hub and a device's window, in English and Turkish, at each window's smallest and at
// a large size: no word of the window's own cut, and every control has words for a person who hears the window; the Mac's
// other rules are SelfTestRules.m's. With
// APPDYNO_SWEEP_LOOK naming a folder, at the hub's own size too, light, dark and both with more contrast, a picture of
// each into it to be judged by eye, and nothing else.
#import "DataPane.h"
#import "FirstRun.h"
#import "HubParts.h"
#import "Place.h"
#import "SelfTest.h"
#import "SendPanel.h"
#import "Settings.h"
#import "ViewsPane.h"
#import "WindowParts.h"
#import "Words.h"

/// What each surface was found to have wrong, by surface, then by what: in any variant.
static NSMutableDictionary<NSString *, NSMutableOrderedSet<NSString *> *> *gCut, *gUnnamed;
/// Whether the variant swept is in English, the language the rules on words are for.
static BOOL gEnglish;
static NSString *gVariant;
/// The panes by the index `showPane:` takes, as the Inspector names them.
static NSString *const kPanes[MVPanes] = {@"Performance", @"Flows", @"Apps", @"Activity", @"Logs", @"Network", @"Accessibility", @"Device", @"Links", @"Push", @"Views", @"Data", @"Design"};

/// What VoiceOver says a control is, or nothing where it would say nothing: its label, its words, or its symbol's.
static NSString *heardAs(NSView *view) {
  if (view.accessibilityLabel.length) return view.accessibilityLabel;
  if ([view isKindOfClass:NSPopUpButton.class]) return ((NSPopUpButton *)view).titleOfSelectedItem ?: @"";
  if ([view isKindOfClass:NSButton.class]) {
    NSButton *button = (NSButton *)view;
    return button.title.length ? button.title : button.image.accessibilityDescription ?
                                                                                      : @"";
  }
  if ([view isKindOfClass:NSSegmentedControl.class]) {
    NSSegmentedControl *segments = (NSSegmentedControl *)view;
    for (NSInteger i = 0; i < segments.segmentCount; i++)
      if (![segments labelForSegment:i].length && ![segments imageForSegment:i].accessibilityDescription.length) return @"";
    return @"segments";
  }
  // a search field is heard as one, with its placeholder; another field's placeholder is gone once it holds words
  if ([view isKindOfClass:NSSearchField.class]) return ((NSSearchField *)view).placeholderString ?: @"";
  if ([view isKindOfClass:NSTextField.class]) return view.accessibilityTitleUIElement ? @"titled" : @"";
  return @"";
}

/// Every control under a view that shows and that a person who hears the window would hear nothing of.
/// An outline's disclosure triangle, AppKit's own, on a row that opens: VoiceOver reads the row as one that opens, which
/// ←/→ open, and has no word for the triangle beside it.
static BOOL triangleOfRowThatOpens(NSView *view) {
  NSOutlineView *outline = [view.superview.superview isKindOfClass:NSOutlineView.class] ? (NSOutlineView *)view.superview.superview : nil;
  NSInteger row = [view.superview isKindOfClass:NSTableRowView.class] ? [outline rowForView:view.superview] : -1;
  return [view.identifier isEqual:NSOutlineViewDisclosureButtonKey] && row >= 0 && [outline isExpandable:[outline itemAtRow:row]] && [outline.accessibilityRole isEqual:NSAccessibilityOutlineRole];
}

static void unnamed(NSView *view, NSMutableOrderedSet<NSString *> *found) {
  if (view.isHiddenOrHasHiddenAncestor || triangleOfRowThatOpens(view)) return;
  BOOL field = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable;
  BOOL control = [view isKindOfClass:NSButton.class] || [view isKindOfClass:NSSwitch.class] || [view isKindOfClass:NSSegmentedControl.class] || [view isKindOfClass:NSSlider.class] || field;
  if (control && !heardAs(view).length) [found addObject:[NSString stringWithFormat:@"%@ %@", view.className, view.identifier ?: @"(no name)"]];
  for (NSView *child in view.subviews) unnamed(child, found);
}

static NSMutableOrderedSet<NSString *> *of(NSMutableDictionary *by, NSString *surface) {
  return by[surface] ?: (by[surface] = [NSMutableOrderedSet orderedSet]);
}

/// What shows of a window: its content, and the toolbar's own items where they stand in it, its buttons and the capsule.
static NSArray<NSView *> *shownIn(NSWindow *window) {
  NSView *top = window.contentView;
  NSMutableArray<NSView *> *roots = [NSMutableArray arrayWithObject:top];
  for (NSToolbarItem *item in window.toolbar.items)
    if (item.view.window == window && ![item.view isDescendantOf:top]) [roots addObject:item.view];
  return roots;
}

/// A surface as it stands: what is cut, unnamed, small, worded against the rules or waiting with no progress, kept by its
/// name; and its picture where one is asked for.
static void look(NSWindow *window, NSString *surface) {
  // drawn as the window in use: each a test keeps behind, the Settings window and the Send panel as the hub; a sheet,
  // AppKit's own window, cannot pose. Under a test the app is never active, and AppKit draws its windows by that: posing
  // changes nothing but a focused field's caret, which the hold below puts away
  if ([window conformsToProtocol:@protocol(MVKeptBehind)]) ((id<MVKeptBehind>)window).poses = YES;
  // drawn again as it poses, and what that starts waited out with the rest
  [window.contentView.superview setNeedsDisplay:YES];
  MVSweepStand(window, [NSString stringWithFormat:@"%@ (%@)", surface, gVariant]);
  MVPump(0.05);
  [window layoutIfNeeded];
  [window displayIfNeeded];
  NSArray *held = MVSweepHold(window);
  MVPump(0.05);
  NSView *top = window.contentView;
  NSArray<NSView *> *roots = shownIn(window);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSView *root in roots) {
    // the toolbar's items stand in the window's frame, past its content
    MVCutWords(root, root == top ? top : top.superview ?
                                                       : top,
               cut);
    unnamed(root, of(gUnnamed, surface));
  }
  MVRulesLook(roots, surface, gEnglish);
  for (NSString *one in cut) [of(gCut, surface) addObject:[NSString stringWithFormat:@"%@ (%@)", one, gVariant]];
  MVSweepPicture(window, surface, gVariant, roots);
  MVSweepLetGo(held);
}

void MVSweepLook(NSWindow *window, NSString *surface) {
  look(window, surface);
}

void MVSweepMissing(NSString *surface) {
  [of(gCut, surface) addObject:[@"it did not stand " stringByAppendingString:gVariant]];
}

static NSDictionary *device(NSString *id, NSString *kind, NSString *state, NSString *name, NSString *platform) {
  return @{@"id": id, @"serial": id, @"kind": kind, @"state": state, @"name": name, @"platform": platform, @"detail": @""};
}

static NSDictionary *catalog(BOOL android) {
  // as appdyno lists them, the newest last, which the sheet takes first: a system whose API has a lean profile says so
  if (android) return @{@"models": @[@{@"name": @"Pixel 9 Pro XL", @"id": @"pixel_9_pro_xl"}],
                        @"systems": @[@{@"id": @"system-images;android-34;google_apis;arm64-v8a"},
                                      @{@"id": @"system-images;android-36;google_apis_playstore;arm64-v8a",
                                        @"lean": @YES}]};
  return @{@"models": @[@{@"name": @"iPhone 17 Pro", @"id": @"a"}],
           @"systems": @[@{@"name": @"iOS 26.5",
                           @"id": @"s1",
                           @"models": @[@"a"]},
                         // as appdyno lists it: a system with a lean list says so, and its sheet stands as a person first sees it
                         @{@"name": @"iOS 27.2",
                           @"id": @"s2",
                           @"models": @[@"a"],
                           @"lean": @YES}]};
}

/// The Send panel beside a device, on each of its panes, as the device's window looks.
static void lookAtSend(MVWindow *device, NSWindow *beside, NSString *where) {
  for (NSNumber *pane in @[@(MVPaneLinks), @(MVPanePush)]) {
    [device showPane:pane.integerValue];
    NSPanel *panel = device.inspector.send.panel;
    panel.appearance = beside.appearance;
    MVPump(0.05);
    look(panel, [NSString stringWithFormat:@"%@: send %@", where, pane.integerValue == MVPanePush ? @"Push" : @"Link"]);
  }
  [device.inspector closeSend];
}

/// A sheet the hub raised, looked at, then put away by its Cancel.
static void lookAtSheet(NSWindow *window, NSString *surface) {
  NSWindow *sheet = window.attachedSheet;
  if (!sheet) return (void)[of(gCut, surface) addObject:[@"no sheet stood " stringByAppendingString:gVariant]];
  look(sheet, surface);
  NSButton *cancel = MVFindControl(sheet.contentView, @"cancel");
  if (cancel) [cancel performClick:nil];
  else [window endSheet:sheet];
  MVPump(0.1);
}

static void sweepHub(NSAppearanceName appearance, NSSize size) {
  MVHub *hub = MVOpenHub(YES);
  NSWindow *window = hub.room.window;
  window.appearance = [NSAppearance appearanceNamed:appearance];
  NSArray *devices = @[device(@"sim", @"simulator", @"running", @"iPhone 17 Pro Max (iOS 27.2)", @"ios"), device(@"old", @"simulator", @"stopped", @"iPhone 16e (iOS 26.5)", @"ios"),
                       device(@"emu", @"emulator", @"stopped", @"Pixel 9 Pro XL (API 36)", @"android"), device(@"phone", @"phone", @"running", @"Samsung Galaxy S25 Ultra", @"android")];
  [hub show:@{@"devices": devices,
              @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  room.behind = YES;
  [room configure:@{@"title": @"sim",
                    @"look": @{@"name": @"iPhone 17 Pro Max", @"frame": @{@"model": @"iPhone 17 Pro Max", @"platform": @"ios"}, @"controls": @[@"back", @"home", @"appSwitch", @"lock", @"rotateLeft", @"rotateRight"]}}];
  [room setPicture:CGSizeMake(1320, 2868)];
  [room useToolbar];
  // after the device came, as a device's coming fits the window to it
  [window setContentSize:size];
  look(window, @"hub: a device chosen");
  for (NSInteger pane = 0; pane < MVPanes; pane++) {
    if (MVSendsFrom(pane)) continue;
    [room showPane:pane];
    MVPump(0.05);
    look(window, [NSString stringWithFormat:@"hub: pane %@", kPanes[pane]]);
  }
  lookAtSend(room, window, @"hub");
  for (NSString *place in @[@"Connect a Phone", @"Goals", @"Tools", @"AI Clients", @"Help"]) {
    [hub goTo:place];
    MVPump(0.05);
    look(window, [@"hub: " stringByAppendingString:place]);
  }
  for (NSString *kind in @[@"simulator", @"emulator"]) {
    [hub poke:@{@"ask": kind}];
    [hub show:@{@"choices": @{kind: catalog([kind isEqual:@"emulator"])}}];
    // it comes in four passes: 0.1 s of them held none on a Mac with its cores taken
    for (int tries = 0; tries < 20 && !window.attachedSheet; tries++) MVPump(0.05);
    MVPump(0.05);
    lookAtSheet(window, [@"sheet: new " stringByAppendingString:kind]);
  }
  // Help → Welcome over the device chosen, which stays behind it
  [hub openWelcome:nil];
  MVPump(0.1);
  look(window, @"welcome");
  [hub skipWelcome:nil];
  MVTapEmits(nil);
  [window orderOut:nil];
}

/// A pane as a person meets it in use, once it shows: the device's conditions read, its apps listed, an agent's calls, a log.
static void fill(MVWindow *window, NSInteger pane) {
  if (pane == MVPaneDevice)
    [window.inspector.device show:@{@"op": @"answer",
                                    @"name": @"device",
                                    @"platform": @"android",
                                    @"conditions": @[@{@"name": @"dark_mode",
                                                       @"value": @"default (now off)",
                                                       @"on": @NO},
                                                     @{@"name": @"text_size",
                                                       @"value": @"1.3",
                                                       @"changed": @YES},
                                                     @{@"name": @"network", @"value": @"full (-1)"},
                                                     // none of it on Android: no row
                                                     @{@"name": @"reduce_transparency",
                                                       @"why": @"Only iOS has this.",
                                                       @"absent": @YES},
                                                     @{@"name": @"battery", @"value": @"default (now 85)"}, @{@"name": @"proxy", @"value": @"none"}, @{@"name": @"location"}]}];
  if (pane == MVPaneApps) [window.inspector showApps:@{@"apps": @[@{@"id": @"dev.appdyno.fixture", @"name": @"appdyno fixture"}, @{@"id": @"com.android.settings", @"name": @"Settings"}],
                                                       @"note": @"Launched appdyno fixture"}];
  if (pane == MVPaneViews) {
    MVViewsPane *views = window.inspector.views;
    views.onSend = ^(__unused NSDictionary *message) {
    };
    NSDictionary * (^view)(NSString *, NSNumber *, NSArray *) = ^(NSString *cls, NSNumber *parent, NSArray *at) {
      NSMutableDictionary *v = [@{@"class": cls,
                                  @"rect": @{@"x": at[0], @"y": at[1], @"width": at[2], @"height": at[3]}} mutableCopy];
      if (parent) v[@"parent"] = parent;
      return v;
    };
    NSMutableDictionary *label = [view(@"UILabel", @1, @[@16, @116, @370, @20]) mutableCopy];
    label[@"id"] = @"uikit_label";
    label[@"text"] = @"UIKit label";
    [views show:@{@"op": @"answer",
                  @"name": @"views",
                  @"ok": @YES,
                  @"framework": @"UIKit inside SwiftUI",
                  @"views": @[view(@"UIWindow", nil, @[@0, @0, @402, @874]), view(@"UIStackView", @0, @[@16, @116, @370, @724]), label]}];
    [views choose:2];
    [views show:@{@"op": @"answer",
                  @"name": @"views",
                  @"picked": @2,
                  @"ok": @YES,
                  @"constraints": @[@"top = superview.top @1000 (UISV-canvas-connection)", @"placed by SwiftUI: no constraints"]}];
  }
  if (pane == MVPaneData) [window.inspector.data show:@{@"op": @"answer",
                                                        @"name": @"data",
                                                        @"part": @"files",
                                                        @"app": @"dev.appdyno.fixture",
                                                        @"reveal": @YES,
                                                        @"entries": @[@{@"path": @"Library",
                                                                        @"size": @"56 KB",
                                                                        @"folder": @YES,
                                                                        @"files": @3},
                                                                      @{@"path": @"Documents/notes.json", @"size": @"26 B"}]}];
  if (pane == MVPaneActivity) {
    [window addActivity:@{@"calls": @[@{@"at": @0,
                                        @"ok": @YES,
                                        @"ms": @3,
                                        @"said": @"Read the screen",
                                        @"client": @"Test Client"},
                                      @{@"at": @1000,
                                        @"ok": @YES,
                                        @"ms": @1322,
                                        @"said": @"Tapped Sign in"},
                                      @{@"at": @2000,
                                        @"ok": @NO,
                                        @"ms": @2001,
                                        @"said": @"Tap",
                                        @"on": @"Continue",
                                        @"failure": @"Not found on the screen"}]}];
    // listed on a later pass: an empty pane looked at has no words to cut
    MVPumpUntilLines(window.inspector.activity, 1);
  }
  if (pane == MVPaneLogs) {
    [window.inspector.logs show:@{@"op": @"logs",
                                  @"reset": @YES,
                                  @"app": @"appdyno fixture"}];
    [window.inspector.logs show:@{@"op": @"logs",
                                  @"lines": @[@{@"text": @"I Fixture: started"}, @{@"text": @"E Fixture: the feed failed to load", @"level": @"error"}]}];
  }
}

/// The Network window on a capture an agent shares: its requests, its rules with one open in its fields, and Stop's
/// question; at its least size where the device's window is small.
static void sweepNetwork(MVWindow *window, NSSize size) {
  [window showPane:MVPaneNetwork];
  MVNetworkPane *pane = window.inspector.network;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  NSWindow *home = pane.home;
  home.appearance = window.nsWindow.appearance;
  [home setContentSize:NSMakeSize(MAX(size.width, home.contentMinSize.width), MAX(size.height, home.contentMinSize.height))];
  NSArray *entries = @[@{@"id": @1,
                         @"method": @"GET",
                         @"url": @"https://api.example.test/v1/feed?page=2",
                         @"status": @200,
                         @"ms": @84,
                         @"bytes": @18420},
                       @{@"id": @2,
                         @"method": @"POST",
                         @"url": @"https://pay.example.test/v1/pay",
                         @"status": @503,
                         @"ms": @12,
                         @"rule": @"aa1111"}];
  NSArray *rules = @[@{@"rule": @"\"pay.example.test/v1/pay\" method=POST status=503",
                       @"id": @"aa1111",
                       @"hits": @1,
                       @"by": @"Acme Agent",
                       @"fields": @{@"method": @"POST", @"host": @"pay.example.test", @"path": @"/v1/pay", @"status": @"503"}},
                     @{@"rule": @"\"api.example.test/v1/feed\" fail=offline off",
                       @"id": @"bb2222",
                       @"hits": @0,
                       @"off": @YES,
                       @"fields": @{@"host": @"api.example.test", @"path": @"/v1/feed", @"fail": @"offline"}}];
  // begun 90 s before the clock the sweep holds, to the whole second: its time gone reads 01:30 in each picture
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @(floor(MVNow().timeIntervalSince1970) * 1000 - 90000),
               @"bodies": @YES,
               @"throttle": @"3g",
               @"throttleBy": @"Acme Agent",
               @"total": @2,
               @"rules": rules,
               @"entries": entries}];
  MVPump(0.05);
  look(home, @"window: network capture shared with an agent");
  [window pokeClick:@"networkShowRules"];
  [window pokeClick:@"networkRule.0"];
  MVPump(0.05);
  look(home, @"window: network rules");
  [window pokeClick:@"networkGo"];
  MVPump(0.1);
  NSWindow *sheet = home.attachedSheet;
  if (sheet) look(sheet, @"sheet: stop a capture");
  else [of(gCut, @"sheet: stop a capture") addObject:[@"no sheet stood " stringByAppendingString:gVariant]];
  if (sheet) [home endSheet:sheet returnCode:NSAlertThirdButtonReturn];
  if (size.width >= 1240) MVSweepNetworkActs(pane);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  [pane openWindow:NO];
}

/// A device's window of its own, with its bar and the numbers beside it.
static void sweepWindow(NSAppearanceName appearance, NSSize size) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  window.poses = YES;
  [window configure:@{@"title": @"emulator-5554",
                      @"look": @{@"name": @"Pixel 9 Pro XL", @"frame": @{@"model": @"Pixel 9 Pro XL", @"platform": @"android"}, @"controls": @[@"back", @"home", @"appSwitch", @"lock", @"rotateLeft", @"rotateRight", @"volumeUp", @"volumeDown"]}}];
  [window setPicture:CGSizeMake(1344, 2992)];
  window.nsWindow.appearance = [NSAppearance appearanceNamed:appearance];
  [window.nsWindow setContentSize:size];
  look(window.nsWindow, @"window: a device of its own");
  [window toggleHud];
  look(window.nsWindow, @"window: the numbers beside it");
  [window toggleHud];
  for (NSInteger pane = 0; pane < MVPanes; pane++) {
    if (MVSendsFrom(pane)) continue;
    [window showPane:pane];
    fill(window, pane);
    // the Inspector opening fits the window to its device: the size asked comes after
    [window.nsWindow setContentSize:size];
    MVPump(0.05);
    look(window.nsWindow, [NSString stringWithFormat:@"window: pane %@", kPanes[pane]]);
  }
  lookAtSend(window, window.nsWindow, @"window");
  sweepNetwork(window, size);
  [window.nsWindow orderOut:nil];
}

static void sweepSettings(NSAppearanceName appearance) {
  // made anew in each language: its words are set as it is made
  [MVSettings.shared setValue:nil forKey:@"window"];
  [MVSettings.shared show];
  NSWindow *settings = MVSettings.shared.window;
  settings.appearance = [NSAppearance appearanceNamed:appearance];
  look(settings, @"settings");
  [settings orderOut:nil];
}

/// How a variant's name says its look.
static NSString *lookNamed(NSAppearanceName appearance) {
  NSDictionary *names = @{NSAppearanceNameAqua: @"light",
                          NSAppearanceNameDarkAqua: @"dark",
                          NSAppearanceNameAccessibilityHighContrastAqua: @"contrast",
                          NSAppearanceNameAccessibilityHighContrastDarkAqua: @"contrast-dark"};
  return names[appearance] ?: appearance;
}

void MVCheckSweep(NSString *_Nullable fixtures) {
  NSURL *movie = MVTestWelcomeMovie(fixtures);
  // a cut is judged where things stand: the Inspector slides open as the first pane shows, and a Mac with its cores
  // taken measured it half way in, past the window's edge
  MVHoldStill(YES);
  // a first run as each picture sets it, and none of this Mac's: Connect a Phone's steps are ticked by it
  MVResetFirstRun();
  gCut = [NSMutableDictionary dictionary];
  gUnnamed = [NSMutableDictionary dictionary];
  MVRulesBegin();
  BOOL pictures = getenv("APPDYNO_SWEEP_LOOK") != NULL;
  NSAppearance *was = NSApp.appearance;
  // a look changes no word and no label: dark and more contrast are drawn only where pictures are asked for, and the
  // hub's own size, where the Inspector stands beside the sidebar, too
  NSArray<NSAppearanceName> *looks = pictures ? @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua, NSAppearanceNameAccessibilityHighContrastAqua, NSAppearanceNameAccessibilityHighContrastDarkAqua] : @[NSAppearanceNameAqua];
  NSMutableArray<NSValue *> *sizes = [@[[NSValue valueWithSize:NSMakeSize(380, 420)], [NSValue valueWithSize:NSMakeSize(520, 520)], [NSValue valueWithSize:NSMakeSize(1600, 1000)]] mutableCopy];
  if (pictures) [sizes insertObject:[NSValue valueWithSize:NSMakeSize(1240, 820)] atIndex:2];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    gEnglish = !turkish.boolValue;
    for (NSAppearanceName appearance in looks)
      for (NSValue *size in sizes) {
        gVariant = [NSString stringWithFormat:@"%@-%@-%.0f", turkish.boolValue ? @"tr" : @"en", lookNamed(appearance), size.sizeValue.width];
        // a line as each begins: the sweep says nothing else until its end, and a run that hears nothing for long ends
        MVEmit(@{@"sweep": gVariant});
        // the app in the look too, as `--look` sets it for a person: a colour taken outside drawing is the app's, which
        // followed the Mac's own look and turned at dusk; and more contrast as a person who asks for it has it, which no
        // look of AppKit's gives a window
        NSApp.appearance = [NSAppearance appearanceNamed:appearance];
        MVTestStrongContrast([lookNamed(appearance) hasPrefix:@"contrast"]);
        // a device's window is the one that goes smaller than the hub's least
        BOOL least = size.sizeValue.width < 520;
        if (!least) sweepHub(appearance, size.sizeValue);
        if (!least) MVSweepFirstRun(appearance, size.sizeValue, [@[@"en-light-1240", @"tr-dark-1240"] containsObject:gVariant] ? movie : nil);
        sweepWindow(appearance, size.sizeValue);
        MVSweepStates(appearance, size.sizeValue);
        MVSweepDesign(appearance, size.sizeValue, gVariant);
        if (!least) sweepSettings(appearance);
      }
  }
  MVTestTurkish(NO);
  MVTestStrongContrast(-1);
  NSApp.appearance = was;
  MVHoldStill(NO);
  NSMutableOrderedSet<NSString *> *surfaces = [NSMutableOrderedSet orderedSetWithArray:gCut.allKeys];
  [surfaces addObjectsFromArray:gUnnamed.allKeys];
  for (NSString *surface in [surfaces.array sortedArrayUsingSelector:@selector(compare:)]) {
    MVCheck([surface stringByAppendingString:@": no word of its own cut, in English and Turkish, small and large"], !gCut[surface].count, [gCut[surface].array componentsJoinedByString:@"; "]);
    MVCheck([surface stringByAppendingString:@": each control has words for a person who hears the window"], !gUnnamed[surface].count, [gUnnamed[surface].array componentsJoinedByString:@"; "]);
  }
  // sizes are judged on the sweep's own sizes and looks, and pictures, which take others, on being whole
  if (pictures) {
    MVPicturesCheck();
    MVStillCheck();
  } else MVRulesCheck();
}
