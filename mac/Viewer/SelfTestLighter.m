// A light device's single features: chosen as it is made, behind the chevron under Lighter, and changed on one that
// exists, in a sheet that says how each stands on it. The parent's words are read with any part of them missing or wrong.
#import "HubParts.h"
#import "Lighter.h"
#import "List.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestSweepRules.h"
#import "Words.h"

static NSButton *_Nullable boxOf(NSView *view, NSString *feature) {
  return MVFindControl(view, [@"lighter." stringByAppendingString:feature]);
}

static NSString *said(NSView *view, NSString *feature) {
  return ((NSTextField *)MVViewNamed(view, [@"lighterSays." stringByAppendingString:feature])).stringValue ?: @"none";
}

/// The first feature whose line is not as tall as its words need where they stand; nil where each is whole.
static NSString *_Nullable squeezed(NSView *view, NSArray<NSDictionary *> *features) {
  [view layoutSubtreeIfNeeded];
  for (NSString *feature in [features valueForKey:@"id"]) {
    NSTextField *line = (NSTextField *)MVViewNamed(view, [@"lighterSays." stringByAppendingString:feature]);
    CGFloat needs = [line.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(line.frame), 10000)].height;
    if (needs < 10 || NSHeight(line.frame) < needs - 0.5) return [NSString stringWithFormat:@"%@: %.0f of %.0f", feature, NSHeight(line.frame), needs];
  }
  return nil;
}

/// Where a view begins on the left, in its window.
static CGFloat beginsAt(NSView *_Nullable view) {
  return view ? NSMinX([view convertRect:view.bounds toView:nil]) : -1;
}

static NSDictionary *feature(NSString *id, NSString *name, NSString *_Nullable state, BOOL waits) {
  NSMutableDictionary *one = [@{@"id": id, @"name": name, @"stops": @"HomeKit and CarPlay do not work"} mutableCopy];
  one[@"state"] = state;
  if (waits) one[@"waits"] = @YES;
  return one;
}

/// A simulator's ten as a parent tells them, of a new device or, with `stand`, of one that runs with some waiting.
static NSArray<NSDictionary *> *ten(BOOL stand) {
  NSArray<NSArray<NSString *> *> *all = @[
    @[@"siri", @"Siri and speech", @"Siri does not answer, and dictation and Shortcuts do not work", @""],
    @[@"media", @"News and media", @"News, Weather, Books, Music, TV, Shazam and Game Center's saved games do not work", @""],
    @[@"health", @"Health and fitness", @"HealthKit gives an app no data, and Health keeps loading", @""],
    @[@"widgets", @"Widgets and wallpaper", @"widgets stay empty, an app's own too, and Live Activities and the wallpaper gallery do not show", @"about 1.9 GB, measured together with one Maps service"],
    @[@"maps", @"Maps", @"Maps gives no turn-by-turn directions and syncs nothing", @""],
    @[@"home", @"Home and car", @"HomeKit and CarPlay do not work", @""],
    @[@"intelligence", @"Intelligence", @"Apple Intelligence, Image Playground, translation and the analysis of photos do not work", @""],
    @[@"mail", @"Mail and calls", @"Mail, Exchange accounts and FaceTime calls do not work", @""],
    @[@"family", @"Family and screen time", @"Find My, Family Sharing, Emergency SOS and Screen Time limits do not work", @""],
    @[@"finance", @"Finance", @"Wallet's orders and financial records do not work", @""]
  ];
  NSArray<NSString *> *states = @[@"on", @"off", @"part"];
  NSMutableArray<NSDictionary *> *told = [NSMutableArray array];
  for (NSArray<NSString *> *one in all) {
    NSMutableDictionary *feature = [@{@"id": one[0], @"name": one[1], @"stops": one[2]} mutableCopy];
    if (one[3].length) feature[@"measured"] = one[3];
    if (stand) feature[@"state"] = states[told.count % 3];
    if (stand && told.count < 2) feature[@"waits"] = @YES;
    [told addObject:feature];
  }
  return told;
}

/// What a parent of another version, or a broken one, may say: what can be read of it stands, and nothing falls.
static void checkWrong(void) {
  MVLighterList *list = [[MVLighterList alloc] initFolded:NO];
  NSArray *wrong = @[@"siri", NSNull.null, @3, @[], @{}, @{@"id": @"a"}, @{@"id": @4,
                                                                           @"name": @"Maps"},
                     @{@"id": @"", @"name": @"Maps"},
                     @{@"id": @"odd",
                       @"name": @"Maps",
                       @"stops": @(NAN),
                       @"measured": @1e300,
                       @"state": @"half",
                       @"waits": @"yes"}];
  [list show:wrong];
  MVCheck(@"lighter: of features told wrong, one with an id and a name stands, off, and says nothing it was not told", MVFindControl(list, @"lighter.a") == nil && boxOf(list, @"odd").state == NSControlStateValueOff && [said(list, @"odd") isEqual:@""] && !list.kept.count, [list.kept componentsJoinedByString:@"|"]);
  NSString *ram = @"its RAM is 4096 MB, and API 36 was measured lean at 2048 MB";
  [list show:@[@{@"id": @"memory", @"name": @"Full memory", @"state": @"on", @"why": ram}, @{@"id": @"sound",
                                                                                             @"name": @"Sound",
                                                                                             @"state": @"on",
                                                                                             @"why": @4}]];
  MVCheck(@"lighter: one that was turned off and stays on says why, in the window's language", [said(list, @"memory") isEqual:MVFormat(@"It was turned off, but stays on: %@.", @[MVSentence(ram)])] && [said(list, @"sound") isEqual:@""], said(list, @"memory"));
  [list show:@[]];
  MVCheck(@"lighter: an empty list has no feature", !boxOf(list, @"odd") && !list.kept.count, nil);
  [list show:nil];
  MVCheck(@"lighter: and so has none", !list.kept.count, nil);
}

/// New Simulator: one checkbox for who does not care, and the features under it for who does.
static void checkNew(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  NSWindow *window = hub.room.window;
  (void)MVHubKeepSaid();
  [hub poke:@{@"ask": @"simulator"}];
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  NSView *sheet = window.attachedSheet.contentView;
  if (!sheet) return MVCheck(@"lighter: New Simulator stands", NO, nil);
  NSDictionary *system = @{@"name": @"iOS 27.2",
                           @"id": @"s",
                           @"models": @[@"a"],
                           @"lean": @YES};
  // every one of them: a list of a few has the room that hides a line squeezed out
  NSArray<NSDictionary *> *features = ten(NO);
  [hub show:@{@"choices": @{@"simulator": @{@"models": @[@{@"name": @"iPhone 17 Pro", @"id": @"a"}], @"systems": @[system], @"features": features}}}];
  MVPump(0.1);
  NSButton *fold = MVFindControl(sheet, @"lighterFold"), *lighter = MVFindControl(sheet, @"newLighter");
  NSButton *siri = boxOf(sheet, @"siri");
  NSTextField *note = (NSTextField *)MVViewNamed(sheet, @"newLighterNote");
  CGFloat shut = NSHeight(sheet.frame);
  MVCheck(@"lighter: a new device's features are behind a chevron, heard by its words, and none stays on", fold && !fold.isHiddenOrHasHiddenAncestor && siri.isHiddenOrHasHiddenAncestor && siri.state == NSControlStateValueOff && [fold.accessibilityLabel isEqual:MVWord(@"Choose What Stays On")], fold.accessibilityLabel);
  [fold performClick:nil];
  MVPump(0.1);
  MVCheck(@"lighter: opened, each has its box, and the sheet is as tall as they need", !siri.isHiddenOrHasHiddenAncestor && NSHeight(sheet.frame) > shut + 40, [NSString stringWithFormat:@"%.0f, then %.0f", shut, NSHeight(sheet.frame)]);
  NSString *stops = MVFormat(@"When off, %@.", @[MVWord(@"HomeKit and CarPlay do not work")]);
  MVCheck(@"lighter: a box says what does not work without it, and VoiceOver hears it as the box's help", [said(sheet, @"home") isEqual:stops] && [boxOf(sheet, @"home").accessibilityHelp isEqual:stops], said(sheet, @"home"));
  NSString *cut = squeezed(sheet, features);
  MVCheck(@"lighter: and each such line stands whole under its box, as the list scrolls", !cut, cut);
  MVCheck(@"lighter: the chevron and its words stand as one button, on the edge of Lighter's note", fabs(beginsAt(fold) - beginsAt(note)) < 6 && [fold.title isEqual:MVWord(@"Choose What Stays On")], [NSString stringWithFormat:@"%.0f, the note at %.0f", beginsAt(fold), beginsAt(note)]);
  [siri performClick:nil];
  MVCheck(@"lighter: with one kept on, Lighter's note speaks of the list and names no service", [note.stringValue isEqual:MVWord(@"Turns off what is not checked below.")], note.stringValue);
  [hub poke:@{@"press": @"create", @"name": @"Made"}];
  NSDictionary *asked = MVHubAsked(@"new").lastObject;
  MVCheck(@"lighter: Create asks for a lean one that keeps what is checked", [asked[@"full"] isEqual:@NO] && [asked[@"keep"] isEqual:@[@"siri"]], asked.description);
  [hub show:@{@"made": @{@"kind": @"simulator", @"problem": @{@"said": @"Incompatible device"}}}];
  MVPump(0.1);
  [lighter performClick:nil];
  MVCheck(@"lighter: with Lighter unchecked the list goes, as nothing is turned off", fold.isHiddenOrHasHiddenAncestor && siri.isHiddenOrHasHiddenAncestor, nil);
  [hub poke:@{@"press": @"create", @"name": @"Made"}];
  asked = MVHubAsked(@"new").lastObject;
  MVCheck(@"lighter: and a full one is asked for with no word of the features", [asked[@"full"] isEqual:@YES] && !asked[@"keep"], asked.description);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVTapEmits(nil);
}

/// The parent's answer to what the sheet asked by the name `ask`, or by nil to what it asked last.
static void answerTo(MVHub *hub, NSString *_Nullable ask, NSDictionary *told) {
  NSMutableDictionary *features = [told mutableCopy];
  features[@"ask"] = ask ?: [hub valueForKey:@"_lighterAsk"];
  [hub show:@{@"features": features}];
}

static void answer(MVHub *hub, NSDictionary *told) {
  answerTo(hub, nil, told);
}

/// The sheet of `device`, asked for from the menu bar's Device menu.
static NSView *_Nullable sheetOf(MVHub *hub, NSString *device) {
  [hub choose:device];
  [hub lighterShown:nil];
  MVPump(0.2);
  return hub.room.window.attachedSheet.contentView;
}

/// One that exists: how each feature stands on it, and what is saved.
static void checkExisting(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running"), MVHubDevice(@"down", @"simulator", @"stopped"), MVHubDevice(@"phone", @"phone", @"running")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  NSWindow *window = hub.room.window;
  (void)MVHubKeepSaid();
  MVCheck(@"lighter: a phone has none of it", !sheetOf(hub, @"phone") && !MVHubAsked(@"features").count, nil);
  NSView *sheet = sheetOf(hub, @"up");
  if (!sheet) return MVCheck(@"lighter: a device's sheet stands", NO, nil);
  NSButton *save = MVFindControl(sheet, @"lighterSave"), *allOff = MVFindControl(sheet, @"lighterAllOff");
  NSDictionary *first = MVHubAsked(@"features").lastObject;
  MVCheck(@"lighter: a device's sheet stands at once, asks how each feature stands, and can save nothing yet", [first isEqual:(@{@"op": @"hub", @"action": @"features", @"id": @"up", @"ask": first[@"ask"] ?: @""})] && !save.enabled && !allOff.enabled, [MVHubAsked(@"features") description]);
  answerTo(hub, @"another", @{@"id": @"down",
                              @"features": @[feature(@"mail", @"Mail and calls", @"on", NO)]});
  MVCheck(@"lighter: what is said of another device is none of this one's", !boxOf(sheet, @"mail"), nil);
  NSArray *stand = @[feature(@"siri", @"Siri and speech", @"on", NO), feature(@"maps", @"Maps", @"off", YES), feature(@"home", @"Home and car", @"part", NO)];
  answer(hub, @{@"id": @"up", @"features": stand});
  MVPump(0.1);
  NSButton *siri = boxOf(sheet, @"siri"), *maps = boxOf(sheet, @"maps"), *home = boxOf(sheet, @"home");
  MVCheck(@"lighter: on, off and partly on, each box as the device has it", siri.state == NSControlStateValueOn && maps.state == NSControlStateValueOff && home.state == NSControlStateValueMixed && !save.enabled, nil);
  MVCheck(@"lighter: one that waits says it is off from the next start, and one partly on says so", [said(sheet, @"maps") hasPrefix:MVWord(@"Off from its next start.")] && [said(sheet, @"home") hasPrefix:MVWord(@"Partly on.")], said(sheet, @"maps"));
  CGFloat title = beginsAt(MVViewNamed(sheet, @"lighterTitle")), list = beginsAt([[hub valueForKey:@"_lighter"] valueForKey:@"_list"]);
  MVCheck(@"lighter: the sheet's title stands on the edge of its list", title >= 0 && fabs(title - list) < 3, [NSString stringWithFormat:@"title at %.0f, list at %.0f", title, list]);
  [home performClick:nil];
  [siri performClick:nil];
  MVCheck(@"lighter: one partly on is turned on whole by a press, and Save can be pressed", home.state == NSControlStateValueOn && save.enabled, nil);
  [siri performClick:nil];
  [home performClick:nil];
  [home performClick:nil];
  [save performClick:nil];
  NSDictionary *asked = MVHubAsked(@"features").lastObject;
  MVCheck(@"lighter: Save asks for what was changed and for no other, and the sheet waits", [asked[@"on"] isEqual:@[@"home"]] && [asked[@"off"] isEqual:@[]] && !save.enabled && !siri.enabled && window.attachedSheet, asked.description);
  answer(hub, @{@"id": @"up",
                @"problem": @{@"said": @"the simulator did not answer", @"fix": @"start it again"}});
  MVPump(0.1);
  NSString *problem = ((MVAnswerView *)[[hub valueForKey:@"_lighter"] valueForKey:@"_answer"]).said;
  MVCheck(@"lighter: why it was not saved is said in the sheet, what was changed stays, and it can be saved again", window.attachedSheet && [problem hasPrefix:MVSentence(@"the simulator did not answer")] && home.state == NSControlStateValueOn && save.enabled, problem);
  [allOff performClick:nil];
  [save performClick:nil];
  asked = MVHubAsked(@"features").lastObject;
  MVCheck(@"lighter: Turn All Off asks for those that were not off", [asked[@"off"] isEqual:@[@"siri", @"home"]] && [asked[@"on"] isEqual:@[]], asked.description);
  answer(hub, @{@"id": @"up", @"features": stand});
  MVPump(0.3);
  MVCheck(@"lighter: saved, the sheet goes", !window.attachedSheet, nil);
  sheet = sheetOf(hub, @"down");
  if (!sheet) return MVCheck(@"lighter: the sheet of a device that is shut down stands", NO, nil);
  answer(hub, @{@"id": @"down", @"features": ten(YES)});
  MVPump(0.1);
  NSString *cut = squeezed(sheet, ten(YES));
  MVCheck(@"lighter: of a whole list each line stands whole", !cut, cut);
  answer(hub, @{@"id": @"down",
                @"features": @[]});
  MVPump(0.1);
  MVCheck(@"lighter: a device of a system with no list says so, and has nothing to save", MVFindControl(sheet, @"lighterSave").isHiddenOrHasHiddenAncestor && !MVFindControl(sheet, @"lighterCancel").isHiddenOrHasHiddenAncestor, nil);
  [MVFindControl(sheet, @"lighterCancel") performClick:nil];
  MVPump(0.3);
  MVCheck(@"lighter: Cancel closes it", !window.attachedSheet, nil);
  sheet = sheetOf(hub, @"up");
  answer(hub, @{@"id": @"up",
                @"problem": @{@"said": @"the simulator did not answer"}});
  MVPump(0.1);
  MVCheck(@"lighter: a device that could not be read offers no change", sheet && MVFindControl(sheet, @"lighterAllOn").isHiddenOrHasHiddenAncestor && MVFindControl(sheet, @"lighterSave").isHiddenOrHasHiddenAncestor, nil);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.3);
  MVTapEmits(nil);
}

/// A sheet closed and opened again as it was read, and Save pressed before the first read's answer: neither a list nor a
/// failure of that read is the save's, which says itself what came of it. The list closed the sheet as if it were saved.
static void checkLate(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  NSWindow *window = hub.room.window;
  (void)MVHubKeepSaid();
  [MVFindControl(sheetOf(hub, @"up"), @"lighterCancel") performClick:nil];
  MVPump(0.3);
  NSString *before = MVHubAsked(@"features").lastObject[@"ask"];
  NSView *sheet = sheetOf(hub, @"up");
  NSArray *stand = @[feature(@"home", @"Home and car", @"on", NO)];
  answer(hub, @{@"id": @"up", @"features": stand});
  NSButton *home = boxOf(sheet, @"home"), *save = MVFindControl(sheet, @"lighterSave");
  [home performClick:nil];
  [save performClick:nil];
  MVAnswerView *says = [[hub valueForKey:@"_lighter"] valueForKey:@"_answer"];
  NSMutableArray<NSString *> *took = [NSMutableArray array];
  for (NSDictionary *late in @[@{@"id": @"up",
                                 @"problem": @{@"said": @"the simulator did not answer"}},
                               @{@"id": @"up", @"features": stand}]) {
    answerTo(hub, before, late);
    MVPump(0.3);
    if (window.attachedSheet.contentView != sheet || save.enabled || !says.waiting) [took addObject:late.description];
  }
  answer(hub, @{@"id": @"up",
                @"problem": @{@"said": @"its folder cannot be written"}});
  MVPump(0.1);
  BOOL said = window.attachedSheet && save.enabled && [says.said hasPrefix:MVSentence(@"its folder cannot be written")];
  MVCheck(@"lighter: an answer to what was asked before Save is not taken for the save's, and why it was not saved is said", sheet && home && before.length && !took.count && said, [NSString stringWithFormat:@"took %@; says %@", took, says.said]);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.3);
  MVTapEmits(nil);
}

/// What stands on `window` looked at by the sweep, then put away.
static void sweep(NSWindow *window, NSString *surface) {
  NSWindow *sheet = window.attachedSheet;
  if (!sheet) return MVSweepMissing(surface);
  MVSweepLook(sheet, surface);
  [window endSheet:sheet];
  MVPump(0.1);
}

void MVSweepLighter(MVHub *hub, NSWindow *window) {
  [hub poke:@{@"ask": @"simulator"}];
  NSDictionary *system = @{@"name": @"iOS 27.2",
                           @"id": @"s",
                           @"models": @[@"a"],
                           @"lean": @YES};
  [hub show:@{@"choices": @{@"simulator": @{@"models": @[@{@"name": @"iPhone 17 Pro", @"id": @"a"}], @"systems": @[system], @"features": ten(NO)}}}];
  for (int tries = 0; tries < 20 && !window.attachedSheet; tries++) MVPump(0.05);
  MVPump(0.05);
  [MVFindControl(window.attachedSheet.contentView, @"lighterFold") performClick:nil];
  [boxOf(window.attachedSheet.contentView, @"siri") performClick:nil];
  MVPump(0.1);
  sweep(window, @"sheet: new simulator, what stays on");
  // the sheet is a chosen device's, and the sweep comes here from the hub's pages, with none chosen
  [hub choose:@"sim"];
  [hub lighterShown:nil];
  answer(hub, @{@"features": ten(YES)});
  MVPump(0.1);
  sweep(window, @"sheet: a device's features");
  [hub lighterShown:nil];
  answer(hub, @{@"problem": @{@"said": @"the simulator did not answer", @"fix": @"start it again"}});
  MVPump(0.1);
  sweep(window, @"sheet: a device's features, not read");
}

void MVCheckLighter(void) {
  checkWrong();
  checkNew();
  checkExisting();
  checkLate();
}
