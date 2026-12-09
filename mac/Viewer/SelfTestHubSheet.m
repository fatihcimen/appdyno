// The sheet that makes a device, which asks as it opens and says in itself what went wrong, and a system it downloads:
// its size and whose terms said before it starts, and a bar as it comes.
#import "HubParts.h"
#import "List.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

/// Where each field and menu of a view ends on the right, in its window.
static void addEdges(NSView *view, NSMutableSet<NSNumber *> *edges) {
  BOOL field = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable;
  if (field || [view isKindOfClass:NSPopUpButton.class]) [edges addObject:@(round(NSMaxX([view convertRect:view.bounds toView:nil])))];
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
                           @"models": @[@"b"]},
                         @{@"name": @"iOS 27.2",
                           @"id": @"s3",
                           @"models": @[@"a", @"b"]}]};
}

void MVCheckHubSheet(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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
  MVCheck(@"sheet: what failed is said in it, with what to do and Try Again", [status hasPrefix:MVSentence(@"No iOS runtime is installed")] && !MVFindControl(sheet, @"newRetry").hidden && !create.enabled, status);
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
  [model selectItemAtIndex:1];
  [system selectItemAtIndex:1];
  [system sendAction:system.action to:system.target];
  MVCheck(@"sheet: a system offers only the models it runs, and the one chosen stays", model.numberOfItems == 1 && [model.selectedItem.representedObject isEqual:@"b"], [model.itemTitles componentsJoinedByString:@"|"]);
  [system selectItemAtIndex:0];
  [system sendAction:system.action to:system.target];
  MVCheck(@"sheet: and where it does not run it, the first it does", model.numberOfItems == 1 && [model.selectedItem.representedObject isEqual:@"a"], [model.itemTitles componentsJoinedByString:@"|"]);
  NSMutableSet<NSNumber *> *edges = [NSMutableSet set];
  [sheet layoutSubtreeIfNeeded];
  addEdges(sheet, edges);
  MVCheck(@"sheet: its name, model and system end on one edge", edges.count == 1, edges.description);
  [hub poke:@{@"press": @"create", @"name": @"Made"}];
  NSDictionary *asked = MVHubAsked(@"new").lastObject;
  MVCheck(@"sheet: Create asks for the model and system chosen, and the sheet stays, making it", [asked[@"model"] isEqual:@"a"] && [asked[@"system"] isEqual:@"s1"] && [asked[@"name"] isEqual:@"Made"] && window.attachedSheet && !create.enabled, [asked description]);
  [hub show:@{@"made": @{@"kind": @"simulator", @"problem": @{@"said": @"Incompatible device"}}}];
  MVPump(0.1);
  MVCheck(@"sheet: why it was not made is said in it, and Create can be pressed again", window.attachedSheet && create.enabled && [((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue isEqual:@"Incompatible device"], nil);
  [hub show:@{@"made": @{@"kind": @"simulator", @"id": @"new"}}];
  MVPump(0.6);
  [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running"), MVHubDevice(@"new", @"simulator", @"stopped")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  MVPump(0.1);
  MVCheck(@"sheet: one made closes it, and is chosen, said as starting", !window.attachedSheet && [MVHubRowTitled(hub, @"new").detail isEqual:MVWord(@"Starting…")] && [[hub valueForKey:@"_shown"][@"id"] isEqual:@"new"], hub.chosen);
  // under a device allow list Create is refused, and the reason is said before it is pressed
  NSString *why = @"The hub was started with a list of allowed devices, so it makes no new one: start it without --allow-devices to make one.";
  [hub poke:@{@"ask": @"emulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  [hub show:@{@"choices": @{@"emulator": @{@"models": @[@{@"name": @"Pixel 9", @"id": @"p"}], @"systems": @[@{@"name": @"API 36", @"id": @"i"}], @"refused": why}}}];
  MVPump(0.1);
  sheet = window.attachedSheet.contentView;
  if (!sheet) return MVCheck(@"sheet: New Emulator stands", NO, nil);
  NSTextField *refused = (NSTextField *)MVViewNamed(sheet, @"newRefused");
  MVCheck(@"sheet: a sheet that can make none says why, whole, and cannot be sent", [refused.stringValue isEqual:MVWord(why)] && !refused.hidden && NSHeight(refused.frame) > 20 && !MVFindControl(sheet, @"create").enabled, refused.stringValue);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVTapEmits(nil);
}

/// A system to download says how large and whose terms before Create, which says it downloads; a bar fills as it comes.
void MVCheckHubDownload(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  NSWindow *window = hub.room.window;
  NSArray<NSDictionary *> *kept = MVHubKeepSaid();
  [hub poke:@{@"ask": @"emulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  NSDictionary *fetch = @{@"parts": @[@"the emulator"],
                          @"bytes": @2293321026,
                          @"disk": @7789740007,
                          @"terms": @"Google's terms"};
  [hub show:@{@"choices": @{@"emulator": @{@"models": @[@{@"id": @"pixel_7", @"name": @"Pixel 7"}], @"systems": @[@{@"id": @"i",
                                                                                                                    @"name": @"API 36, google apis",
                                                                                                                    @"models": @[@"pixel_7"],
                                                                                                                    @"fetch": fetch}]}}}];
  MVPump(0.1);
  NSView *sheet = window.attachedSheet.contentView;
  if (!sheet) return MVCheck(@"download: the sheet stands", NO, nil);
  // answered as it still opens, as a hub answers at once: what it holds stands inside it, its margin kept
  [sheet layoutSubtreeIfNeeded];
  NSString *out = outOfSheet(sheet, sheet);
  MVCheck(@"sheet: answered as it opens, each control stands inside it with its margin", !out, [NSString stringWithFormat:@"%@ out of %@", out, NSStringFromRect(sheet.bounds)]);
  NSTextField *said = (NSTextField *)MVViewNamed(sheet, @"newFetch");
  NSButton *create = MVFindControl(sheet, @"create");
  MVCheck(@"download: the sheet says how large and whose terms, whole, before its button, which says it downloads", !said.hidden && [said.stringValue containsString:MVDecimal(2.3)] && [said.stringValue containsString:@"https://developer.android.com/studio/terms"] && NSHeight(said.frame) > 30 && [create.title isEqual:MVWord(@"Download and Create")] && create.enabled, said.stringValue);
  [hub poke:@{@"press": @"create", @"name": @""}];
  MVCheck(@"download: the press says the person read what it downloads", [[MVHubAsked(@"new").lastObject objectForKey:@"fetch"] isEqual:@YES], kept.description);
  [hub show:@{@"making": @{@"kind": @"emulator", @"said": @"downloading", @"done": @0.25}}];
  MVPump(0.1);
  NSProgressIndicator *bar = (NSProgressIndicator *)MVViewNamed(sheet, @"newProgress");
  NSString *status = ((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue;
  MVCheck(@"download: a bar fills as it comes, and the sheet stays", !bar.hidden && bar.doubleValue == 0.25 && window.attachedSheet && !create.enabled && [status isEqual:MVFormat(@"Downloading from Google, %@", @[MVPercent(25)])], status);
  [hub show:@{@"made": @{@"kind": @"emulator", @"problem": @{@"said": @"The download failed"}}}];
  MVPump(0.1);
  MVCheck(@"download: one that failed leaves the bar, says why, and can be pressed again", bar.hidden && create.enabled, nil);
  [hub poke:@{@"press": @"create", @"name": @""}];
  MVClickControl(window.attachedSheet, MVFindControl(sheet, @"cancel"), @"cancel");
  MVPump(0.1);
  MVCheck(@"download: Cancel while it downloads stops it, and the sheet goes", [[MVHubAsked(@"cancel").lastObject objectForKey:@"kind"] isEqual:@"emulator"] && !window.attachedSheet, kept.description);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVTapEmits(nil);
}
