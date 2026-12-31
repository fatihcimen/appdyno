// The sheet that makes a device, which asks as it opens and says in itself what went wrong, and a system it downloads:
// its size and whose terms said before it starts, then the new device's row, with a bar as it comes and a Stop.
#import "HubParts.h"
#import "List.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

/// Where each field and menu of a view ends on the right, in its window.
static void addEdges(NSView *view, NSMutableSet<NSNumber *> *edges) {
  BOOL field = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable;
  // a field ends where the plate it stands on does
  NSView *seen = field ? view.superview : view;
  if (field || [view isKindOfClass:NSPopUpButton.class]) [edges addObject:@(round(NSMaxX([seen convertRect:seen.bounds toView:nil])))];
  for (NSView *sub in view.subviews) addEdges(sub, edges);
}

/// The first control under `view` that does not stand inside `sheet` with a margin, by name or kind; nil where all do.
static NSString *_Nullable outOfSheet(NSView *view, NSView *sheet) {
  for (NSView *part in view.subviews) {
    if (part.isHiddenOrHasHiddenAncestor) continue;
    BOOL control = [part isKindOfClass:NSControl.class] && (![part isKindOfClass:NSTextField.class] || ((NSTextField *)part).editable);
    if (control && !NSContainsRect(NSInsetRect(sheet.bounds, 12, 12), [part convertRect:part.bounds toView:sheet])) return part.identifier ?: NSStringFromClass(part.class);
    NSString *deeper = outOfSheet(part, sheet);
    if (deeper) return deeper;
  }
  return nil;
}

/// The first field a person types in under a view.
static NSTextField *_Nullable fieldIn(NSView *view) {
  if ([view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable) return (NSTextField *)view;
  for (NSView *sub in view.subviews)
    if (fieldIn(sub)) return fieldIn(sub);
  return nil;
}

static NSDictionary *catalog(void) {
  return @{@"models": @[@{@"name": @"iPhone 18 Pro", @"id": @"a"}, @{@"name": @"iPhone Duo", @"id": @"b"}],
           @"systems": @[@{@"name": @"iOS 26.5",
                           @"id": @"s1",
                           @"models": @[@"a"]},
                         @{@"name": @"iOS 27.2",
                           @"id": @"s2",
                           @"models": @[@"b"],
                           @"lean": @YES},
                         @{@"name": @"iOS 27.2",
                           @"id": @"s3",
                           @"models": @[@"a", @"b"],
                           @"lean": @YES}]};
}

void MVCheckHubSheet(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  NSWindow *window = hub.room.window;
  NSArray<NSDictionary *> *kept = MVHubKeepSaid();
  [hub poke:@{@"ask": @"simulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  NSWindow *panel = window.attachedSheet;
  NSView *sheet = panel.contentView;
  if (!panel || !sheet) return MVCheck(@"sheet: it stands at once", NO, nil);
  NSButton *create = MVFindControl(sheet, @"create");
  [sheet layoutSubtreeIfNeeded];
  NSString *out = outOfSheet(sheet, sheet);
  MVCheck(@"sheet: as it waits, each control stands inside it with its margin", !out, [NSString stringWithFormat:@"%@ out of %@", out, NSStringFromRect(sheet.bounds)]);
  MVCheck(@"sheet: it stands at once, asks what can be made, and waits", sheet && [[MVHubAsked(@"choices").lastObject objectForKey:@"kind"] isEqual:@"simulator"] && !create.enabled && [((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue isEqual:MVWord(@"Reading what this Mac can make…")], kept.description);
  NSTextField *name = fieldIn(sheet);
  MVCheck(@"sheet: its name field is heard by the name beside it, typed in or not", [name.accessibilityLabel isEqual:MVWord(@"Name")], name.accessibilityLabel);
  [hub show:@{@"choices": @{@"simulator": @{@"problem": @{@"said": @"No iOS runtime is installed", @"fix": @"Xcode, Settings, Components: get iOS, then try again"}}}}];
  MVPump(0.1);
  NSString *status = ((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue;
  NSString *retry = MVFoundAs(MVFindControl(sheet, @"newRetry"), sheet), *creates = MVFoundAs(create, sheet);
  MVCheck(@"sheet: what failed is said in it, with what to do and Try Again", [status hasPrefix:MVSentence(@"No iOS runtime is installed")] && [retry isEqual:@"stands"] && [creates isEqual:@"waits"], [NSString stringWithFormat:@"%@; Try Again %@, Create %@", status, retry, creates]);
  MVClickControl(panel, MVFindControl(sheet, @"newRetry"), @"newRetry");
  MVPump(0.1);
  MVCheck(@"sheet: Try Again asks again", MVHubAsked(@"choices").count == 2, kept.description);
  [hub show:@{@"choices": @{@"simulator": catalog()}}];
  MVPump(0.1);
  NSPopUpButton *system = (NSPopUpButton *)MVViewNamed(sheet, @"system"), *model = (NSPopUpButton *)MVViewNamed(sheet, @"model");
  // two runtimes of one name, as iOS 27.2 and the iOS 27.2 of one model: each a row, and the newest chosen
  NSRect pressed = [create convertRect:create.bounds toView:nil];
  MVCheck(@"sheet: filled, it is as tall as its rows, its buttons as far from its foot as its title from its head", NSMinY(pressed) < 26, [NSString stringWithFormat:@"%.0f under Create", NSMinY(pressed)]);
  MVCheck(@"sheet: a system of a name another has is a row of its own, and the last is chosen", system.numberOfItems == 3 && system.indexOfSelectedItem == 2 && create.enabled, [NSString stringWithFormat:@"%ld rows, %ld chosen", (long)system.numberOfItems, (long)system.indexOfSelectedItem]);
  NSButton *lighter = MVFindControl(sheet, @"newLighter");
  NSTextField *note = (NSTextField *)MVViewNamed(sheet, @"newLighterNote");
  MVCheck(@"sheet: Lighter stands checked for a system with a lean list", lighter.enabled && lighter.state == NSControlStateValueOn, lighter.title);
  MVCheck(@"sheet: Lighter explains the services it turns off, also to VoiceOver", [note.stringValue isEqual:MVWord(@"Turns off widgets, Live Activities and services like Siri on this simulator.")] && [note.stringValue isEqual:lighter.accessibilityHelp] && !note.isHiddenOrHasHiddenAncestor, note.stringValue);
  [lighter performClick:nil];
  MVCheck(@"sheet: choosing standard changes the explanation", lighter.state == NSControlStateValueOff && [note.stringValue isEqual:MVWord(@"Keeps the standard iOS services available.")], note.stringValue);
  [lighter performClick:nil];
  [model selectItemAtIndex:1];
  [system selectItemAtIndex:1];
  [system sendAction:system.action to:system.target];
  MVCheck(@"sheet: a system offers only the models it runs, and the one chosen stays", model.numberOfItems == 1 && [model.selectedItem.representedObject isEqual:@"b"], [model.itemTitles componentsJoinedByString:@"|"]);
  [system selectItemAtIndex:0];
  [system sendAction:system.action to:system.target];
  MVCheck(@"sheet: and where it does not run it, the first it does", model.numberOfItems == 1 && [model.selectedItem.representedObject isEqual:@"a"], [model.itemTitles componentsJoinedByString:@"|"]);
  MVCheck(@"sheet: Lighter is off and cannot be chosen for a system with no lean list, made full", !lighter.enabled && lighter.state == NSControlStateValueOff, nil);
  MVCheck(@"sheet: a system without a lean profile says why Lighter is off", [note.stringValue isEqual:MVWord(@"This system version only supports standard mode.")], note.stringValue);
  NSMutableSet<NSNumber *> *edges = [NSMutableSet set];
  [sheet layoutSubtreeIfNeeded];
  addEdges(sheet, edges);
  MVCheck(@"sheet: its name, model and system end on one edge", edges.count == 1, edges.description);
  [hub poke:@{@"press": @"create", @"name": @"Made"}];
  NSDictionary *asked = MVHubAsked(@"new").lastObject;
  MVCheck(@"sheet: Create asks for the model and system chosen, and the sheet stays, making it", [asked[@"model"] isEqual:@"a"] && [asked[@"system"] isEqual:@"s1"] && [asked[@"name"] isEqual:@"Made"] && [asked[@"full"] isEqual:@YES] && window.attachedSheet && !create.enabled, [asked description]);
  [hub show:@{@"made": @{@"kind": @"simulator", @"problem": @{@"said": @"Incompatible device"}}}];
  MVPump(0.1);
  MVCheck(@"sheet: why it was not made is said in it, and Create can be pressed again", window.attachedSheet && create.enabled && [((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue isEqual:@"Incompatible device"], nil);
  [system selectItemAtIndex:2];
  [system sendAction:system.action to:system.target];
  [hub poke:@{@"press": @"create", @"name": @"Made"}];
  asked = MVHubAsked(@"new").lastObject;
  MVCheck(@"sheet: of a system with a lean list, Create asks for a lean one, Lighter left checked", [asked[@"system"] isEqual:@"s3"] && [asked[@"full"] isEqual:@NO], [asked description]);
  [hub show:@{@"made": @{@"kind": @"simulator", @"problem": @{@"said": @"Incompatible device"}}}];
  MVPump(0.1);
  lighter.state = NSControlStateValueOff;
  [lighter sendAction:lighter.action to:lighter.target];
  [hub poke:@{@"press": @"create", @"name": @"Made"}];
  asked = MVHubAsked(@"new").lastObject;
  MVCheck(@"sheet: and a full one, Lighter unchecked", [asked[@"full"] isEqual:@YES], [asked description]);
  [hub show:@{@"made": @{@"kind": @"simulator", @"id": @"new"}}];
  MVPump(0.6);
  [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running"), MVHubDevice(@"new", @"simulator", @"stopped")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  MVPump(0.1);
  MVCheck(@"sheet: one made closes it, and is chosen, said as starting", !window.attachedSheet && [MVHubRowTitled(hub, @"new").detail isEqual:MVWord(@"Starting…")] && [[hub valueForKey:@"_shown"][@"id"] isEqual:@"new"], hub.chosen);
  // under a device allow list Create is refused, and the reason is said before it is pressed
  NSString *why = @"The hub was started with a list of allowed devices, so it makes no new one: start it again without that list to make one.";
  [hub poke:@{@"ask": @"emulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  NSDictionary *leanSystem = @{@"name": @"API 36",
                               @"id": @"i",
                               @"lean": @YES};
  [hub show:@{@"choices": @{@"emulator": @{@"models": @[@{@"name": @"Pixel 9", @"id": @"p"}], @"systems": @[leanSystem], @"refused": why}}}];
  MVPump(0.1);
  sheet = window.attachedSheet.contentView;
  if (!sheet) return MVCheck(@"sheet: New Emulator stands", NO, nil);
  NSTextField *refused = (NSTextField *)MVViewNamed(sheet, @"newRefused");
  MVCheck(@"sheet: a sheet that can make none says why, whole, and cannot be sent", [refused.stringValue isEqual:MVWord(why)] && !refused.hidden && NSHeight(refused.frame) > 20 && !MVFindControl(sheet, @"create").enabled, refused.stringValue);
  lighter = MVFindControl(sheet, @"newLighter");
  note = (NSTextField *)MVViewNamed(sheet, @"newLighterNote");
  MVCheck(@"sheet: New Emulator has its Lighter, in its own words, checked for a system that can be lean", [lighter.title isEqual:MVWord(@"Lighter")] && lighter.state == NSControlStateValueOn && [note.stringValue isEqual:MVWord(@"Uses less memory. Runs without sound in the Appdyno window.")], note.stringValue);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVTapEmits(nil);
}

/// The Stop on the row a press of Download and Create made, by the name the sheet asked for it by.
static NSButton *_Nullable stopOf(NSWindow *window, NSString *ask) {
  [window layoutIfNeeded];
  return MVFindControl(window.contentView, [NSString stringWithFormat:@"Stop:%@%@", MVMakingKey, ask]);
}

/// What the sheet asks the hub to make, pressed with this name: the name it gave the making, from what it sent.
static NSString *pressCreate(MVHub *hub, NSString *name) {
  [hub poke:@{@"press": @"create", @"name": name}];
  return [MVHubAsked(@"new").lastObject objectForKey:@"ask"] ?: @"";
}

/// A system to download says how large and whose terms before Create, which says it downloads. Pressed, the sheet goes:
/// the new device has its row at once, which fills a bar as it comes, says how much has come, and has a Stop, while the
/// hub opens another sheet; how it ended is said on that row, which then goes.
void MVCheckHubDownload(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  NSWindow *window = hub.room.window;
  NSArray<NSDictionary *> *kept = MVHubKeepSaid();
  NSDictionary *fetch = @{@"parts": @[@"the emulator"],
                          @"bytes": @2293321026,
                          @"disk": @7789740007,
                          @"terms": @"Google's terms"};
  // one here, which the sheet makes in itself, and the newest to download, chosen as the sheet opens
  NSDictionary * (^offering)(NSDictionary *) = ^(NSDictionary *part) {
    return @{@"choices": @{@"emulator": @{@"models": @[@{@"id": @"pixel_7", @"name": @"Pixel 7"}], @"systems": @[@{@"id": @"h",
                                                                                                                   @"name": @"API 35, google apis",
                                                                                                                   @"models": @[@"pixel_7"]},
                                                                                                                 @{@"id": @"i",
                                                                                                                   @"name": @"API 36, google apis",
                                                                                                                   @"models": @[@"pixel_7"],
                                                                                                                   @"fetch": part}]}}};
  };
  NSDictionary *choices = offering(fetch);
  NSView *_Nullable (^openSheet)(void) = ^NSView * {
    [hub poke:@{@"ask": @"emulator"}];
    // it comes a few passes after it is asked for
    for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
    [hub show:choices];
    MVPump(0.1);
    return window.attachedSheet.contentView;
  };
  NSView *sheet = openSheet();
  if (!sheet) return MVCheck(@"download: the sheet stands", NO, nil);
  // answered as it still opens, as a hub answers at once: what it holds stands inside it, its margin kept
  [sheet layoutSubtreeIfNeeded];
  NSString *out = outOfSheet(sheet, sheet);
  MVCheck(@"sheet: answered as it opens, each control stands inside it with its margin", !out, [NSString stringWithFormat:@"%@ out of %@", out, NSStringFromRect(sheet.bounds)]);
  NSTextField *said = (NSTextField *)MVViewNamed(sheet, @"newFetch");
  NSButton *create = MVFindControl(sheet, @"create");
  MVCheck(@"download: the sheet says how large and whose terms, whole, before its button, which says it downloads", !said.hidden && [said.stringValue containsString:MVDecimal(2.3)] && [said.stringValue containsString:@"https://developer.android.com/studio/terms"] && NSHeight(said.frame) > 30 && [create.title isEqual:MVWord(@"Download and Create")] && create.enabled, said.stringValue);
  NSMutableDictionary *accepted = fetch.mutableCopy;
  accepted[@"terms"] = @"";
  [hub show:offering(accepted)];
  MVPump(0.1);
  MVCheck(@"download: terms accepted on this Mac once are not said again, and its size is", !said.hidden && [said.stringValue containsString:MVDecimal(2.3)] && ![said.stringValue containsString:@"https:"], said.stringValue);
  NSString *ask = pressCreate(hub, @"");
  MVCheck(@"download: the press says the person read what it downloads, and names what it makes", [[MVHubAsked(@"new").lastObject objectForKey:@"fetch"] isEqual:@YES] && ask.length, kept.description);
  MVPump(0.2);
  MVRow *row = MVHubRowTitled(hub, @"Pixel 7");
  MVCheck(@"download: the sheet goes at once, and the new device has its row in the sidebar, said where it went", !window.attachedSheet && [row.key isEqual:[MVMakingKey stringByAppendingString:ask]] && [MVLastAnnounced() isEqual:MVFormat(@"%@: the download goes on in the sidebar", @[@"Pixel 7"])], MVLastAnnounced());
  // a download takes minutes: its time set back rather than waited for
  ((MVMaking *)[[hub valueForKey:@"_makings"] objectForKey:ask]).since = [NSDate dateWithTimeIntervalSinceNow:-12];
  [hub show:@{@"making": @{@"kind": @"emulator", @"ask": ask, @"said": @"downloading", @"done": @0.25}}];
  NSButton *stop = stopOf(window, ask);
  MVWaitView *wait = MVHubWaitIn([hub valueForKey:@"_list"]);
  NSString *words = MVFormat(@"%@ of %@ GB", @[MVDecimal(0.25 * 2.293321026), MVDecimal(2.293321026)]);
  NSProgressIndicator *bar = wait.indicator;
  MVCheck(@"download: its row fills a bar as it comes, says how much of how much, and how long past 3 s", bar.style == NSProgressIndicatorStyleBar && !bar.hiddenOrHasHiddenAncestor && bar.doubleValue == 0.25 && [wait.words isEqual:words] && [wait.elapsed isEqual:MVFormat(@"%@ s", @[@"12"])], [NSString stringWithFormat:@"%@ | %@ | %.2f", wait.words, wait.elapsed, bar.doubleValue]);
  NSView *cell = stop.superview;
  NSRect barIn = [bar convertRect:bar.bounds toView:cell], stopIn = [stop convertRect:stop.bounds toView:cell];
  MVCheck(@"download: its bar and its Stop stand inside its row, the bar short of the Stop", stop && [stop.title isEqual:MVWord(@"Stop")] && NSContainsRect(NSInsetRect(cell.bounds, -0.5, -0.5), barIn) && NSContainsRect(cell.bounds, stopIn) && NSMaxX(barIn) <= NSMinX(stopIn), [NSString stringWithFormat:@"%@ and %@ in %@", NSStringFromRect(barIn), NSStringFromRect(stopIn), NSStringFromRect(cell.bounds)]);
  // the hub answers all else meanwhile: another sheet opens and asks, and the download's word is its row's alone
  [hub poke:@{@"ask": @"simulator"}];
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  [hub show:@{@"making": @{@"kind": @"emulator", @"ask": ask, @"said": @"downloading", @"done": @0.5}}];
  MVPump(0.1);
  NSString *status = ((NSTextField *)MVViewNamed(window.attachedSheet.contentView, @"newStatus")).stringValue;
  MVCheck(@"download: meanwhile the hub opens another sheet, which asks what it can make, and the row fills on", [[MVHubAsked(@"choices").lastObject objectForKey:@"kind"] isEqual:@"simulator"] && [status isEqual:MVWord(@"Reading what this Mac can make…")] && MVHubRowTitled(hub, @"Pixel 7").waitsPart.doubleValue == 0.5, status);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  stop = stopOf(window, ask);
  [stop performClick:nil];
  MVPump(0.1);
  NSDictionary *cancel = MVHubAsked(@"cancel").lastObject;
  row = MVHubRowTitled(hub, @"Pixel 7");
  MVCheck(@"download: its Stop asks the hub to stop that one by its name, and the row says it stops, with no Stop", [cancel[@"kind"] isEqual:@"emulator"] && [cancel[@"ask"] isEqual:ask] && [row.detail isEqual:MVWord(@"Stopping…")] && !row.button, kept.description);
  [hub show:@{@"made": @{@"kind": @"emulator", @"ask": ask, @"stopped": @YES}}];
  row = MVHubRowTitled(hub, @"Pixel 7");
  MVCheck(@"download: stopped, its row says so, spoken, then goes", [row.detail isEqual:MVWord(@"Download stopped")] && !row.waitsSince && !row.button && [MVLastAnnounced() isEqual:MVWord(@"Download stopped")], row.detail);
  ((MVMaking *)[[hub valueForKey:@"_makings"] objectForKey:ask]).ends = [NSDate dateWithTimeIntervalSinceNow:-1];
  [hub forgetEnded];
  // with no device at all the page beside the list offers the ways to a first one: a kind says so beside the others' devices
  BOOL gone = !MVHubRowTitled(hub, @"Pixel 7") && !MVHubRowTitled(hub, MVWord(@"No emulator yet"));
  [hub show:@{@"devices": @[MVHubDevice(@"iPhone 17", @"simulator", @"stopped")],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVCheck(@"download: gone, the kind says again it has none yet", gone && MVHubRowTitled(hub, MVWord(@"No emulator yet")), [hub.rowTitles componentsJoinedByString:@"|"]);
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  // one that failed says why on its row, whole, with what to do, and goes as well
  if (!openSheet()) return MVCheck(@"download: the sheet stands again", NO, nil);
  ask = pressCreate(hub, @"Mine");
  NSDictionary *problem = @{@"said": @"The download failed", @"fix": @"try again"};
  [hub show:@{@"made": @{@"kind": @"emulator", @"ask": ask, @"problem": problem}}];
  row = MVHubRowTitled(hub, @"Mine");
  MVCheck(@"download: one that failed says why on its row, whole, and what to do, with nothing to press", row.wraps && [row.detail isEqual:MVProblemWords(problem)] && !row.button && [MVLastAnnounced() isEqual:MVProblemWords(problem)], row.detail);
  ((MVMaking *)[[hub valueForKey:@"_makings"] objectForKey:ask]).ends = [NSDate dateWithTimeIntervalSinceNow:-1];
  [hub forgetEnded];
  MVCheck(@"download: and then its row goes", !MVHubRowTitled(hub, @"Mine"), nil);
  // one made gives way to its device's row, which starts, chosen as nothing else was
  if (!openSheet()) return MVCheck(@"download: the sheet stands a third time", NO, nil);
  ask = pressCreate(hub, @"Pixel Mine");
  [hub show:@{@"made": @{@"kind": @"emulator", @"ask": ask, @"id": @"Pixel_Mine"}}];
  BOOL starts = [MVHubRowTitled(hub, @"Pixel Mine").detail isEqual:MVWord(@"Starting…")];
  [hub show:@{@"devices": @[MVHubDevice(@"Pixel_Mine", @"emulator", @"stopped")],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVPump(0.1);
  MVCheck(@"download: made, its row says it starts, then gives way to the device's, chosen and starting", starts && !MVHubRowTitled(hub, @"Pixel Mine") && [MVHubRowTitled(hub, @"Pixel_Mine").detail isEqual:MVWord(@"Starting…")] && [[hub valueForKey:@"_shown"][@"id"] isEqual:@"Pixel_Mine"], [hub.rowTitles componentsJoinedByString:@"|"]);
  // a system here is made in the sheet, which stays: its Cancel stops that one by its name, and the sheet goes
  if (!openSheet()) return MVCheck(@"download: the sheet stands a fourth time", NO, nil);
  NSPopUpButton *system = (NSPopUpButton *)MVViewNamed(window.attachedSheet.contentView, @"system");
  [system selectItemAtIndex:0];
  [system sendAction:system.action to:system.target];
  ask = pressCreate(hub, @"Here");
  BOOL stays = window.attachedSheet != nil && !MVHubRowTitled(hub, @"Here");
  MVClickControl(window.attachedSheet, MVFindControl(window.attachedSheet.contentView, @"cancel"), @"cancel");
  MVPump(0.1);
  cancel = MVHubAsked(@"cancel").lastObject;
  MVCheck(@"download: Cancel while the sheet makes one stops it by its name, and the sheet goes", stays && [cancel[@"kind"] isEqual:@"emulator"] && [cancel[@"ask"] isEqual:ask] && !window.attachedSheet, kept.description);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVTapEmits(nil);
}
