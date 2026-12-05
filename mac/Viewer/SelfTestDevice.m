// The Device pane in a window kept behind: what it asks as it shows, each row as the parent reads it or why it cannot be,
// what a change sends, one at a time, what an answer says, and Put Back All.
#import "DeviceSaid.h"
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// The conditions as an emulator reads them: one changed here, one its platform has not got, one only a phone refuses,
/// and Bold Text on.
static NSDictionary *listSaid(void) {
  return @{@"op": @"answer",
           @"name": @"device",
           @"platform": @"android",
           @"conditions": @[
             @{@"name": @"dark_mode",
               @"value": @"default (now off)",
               @"on": @NO},
             @{@"name": @"text_size",
               @"value": @"1.3",
               @"changed": @YES},
             @{@"name": @"reduce_transparency",
               @"why": @"Android has no Reduce Transparency setting.",
               @"absent": @YES},
             @{@"name": @"network", @"value": @"full (-1)"},
             @{@"name": @"battery", @"value": @"default (now 85)"},
             @{@"name": @"doze",
               @"value": @"on (now IDLE)",
               @"on": @YES},
             @{@"name": @"display", @"value": @"tablet (1080x2400, 288 dpi)"},
             @{@"name": @"status_bar",
               @"value": @"off (allowed 0)",
               @"on": @NO},
             @{@"name": @"proxy", @"value": @"none"},
             @{@"name": @"locale", @"value": @"en-US"},
             @{@"name": @"bold_text",
               @"value": @"on",
               @"on": @YES},
             @{@"name": @"call", @"why": @"Only an emulator takes a call from here."},
             @{@"name": @"location"},
           ]};
}

/// The view under `view` that has this identifier, or says these words.
static NSView *_Nullable viewIdentified(NSView *view, NSString *name) {
  if ([view.identifier isEqual:name]) return view;
  for (NSView *inside in view.subviews) {
    NSView *found = viewIdentified(inside, name);
    if (found) return found;
  }
  return nil;
}

static NSView *_Nullable viewSaying(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:words]) return view;
  for (NSView *inside in view.subviews) {
    NSView *found = viewSaying(inside, words);
    if (found) return found;
  }
  return nil;
}

static void nothing(__unused void *info) {
}

/// The pane's rows are steps handed on, each on a wake of the run loop of its own: one a step leaves more to do, as an
/// event handed on does, waits for the run loop to sleep, where a timer due at once ran it in the same wake.
static void checkInPasses(void) {
  __block int wakes = 0;
  CFRunLoopObserverRef woke = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopAfterWaiting, YES, 0, ^(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity) {
    wakes++;
  });
  CFRunLoopSourceContext context = {.perform = nothing};
  // held by each step, which may come after the check has given up on it
  id held = CFBridgingRelease(CFRunLoopSourceCreate(NULL, 0, &context));
  CFRunLoopSourceRef busy = (__bridge CFRunLoopSourceRef)held;
  CFRunLoopAddObserver(CFRunLoopGetMain(), woke, kCFRunLoopCommonModes);
  CFRunLoopAddSource(CFRunLoopGetMain(), busy, kCFRunLoopCommonModes);
  NSMutableArray<NSNumber *> *ran = [NSMutableArray array];
  dispatch_block_t step = ^{
    [ran addObject:@(wakes)];
    CFRunLoopSourceSignal((__bridge CFRunLoopSourceRef)held);
  };
  MVInPasses(@[step, step, step]);
  MVPump(0.3);
  CFRunLoopRemoveSource(CFRunLoopGetMain(), busy, kCFRunLoopCommonModes);
  CFRunLoopRemoveObserver(CFRunLoopGetMain(), woke, kCFRunLoopCommonModes);
  CFRelease(woke);
  BOOL apart = ran.count == 3 && ran[0].intValue < ran[1].intValue && ran[1].intValue < ran[2].intValue;
  MVCheck(@"device: its rows come on a wake of the run loop each, though a step leaves more to do", apart, ran.description);
}

void MVCheckDevice(void) {
  MVWindow *window = [MVWindow new];
  checkInPasses();
  window.behind = YES;
  [window configure:@{@"title": @"device",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  MVDevicePane *pane = window.inspector.device;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  // the Inspector of a window of its own stands closed until a pane is asked for
  [window showPane:MVPanePerf];
  MVPump(0.3);
  [window pokeClick:@"tabDevice"];
  MVPump(0.3);
  MVCheck(@"device: its tab shows the pane, which asks for every condition as it shows", window.inspector.chosen == MVPaneDevice && sent.count == 1 && [sent[0][@"name"] isEqual:@"deviceList"], sent.description);
  MVCheck(@"device: nothing can be changed before the device is read", [[pane shown:@"dark_mode"] hasPrefix:@"disabled"] && !MVFindControl(window.nsWindow.contentView, @"deviceBack").enabled, [pane shown:@"dark_mode"]);
  // the platform is said first, before the device is read: a menu offers its own, a row of another platform's stands
  // hidden, and a field shows nothing that would read as the device's own
  [pane show:@{@"op": @"answer", @"name": @"device", @"platform": @"android"}];
  NSDictionary<NSString *, MVConditionRow *> *rows = [pane valueForKey:@"_rows"];
  NSTextField *reading = [pane valueForKey:@"_reading"];
  NSString *before = [@[[pane shown:@"liquid_glass"], [pane shown:@"standby"], [pane shown:@"show_borders"], [pane shown:@"animations"], @([(NSPopUpButton *)rows[@"text_size"].control numberOfItems]), @([(NSPopUpButton *)rows[@"display"].control numberOfItems]), rows[@"locale"].field.placeholderString ?: @""] componentsJoinedByString:@"|"];
  MVCheck(@"device: told the platform first, it offers its choices and keeps to its own rows while the device is read", [before isEqual:@"absent|absent|absent|disabled: |8|2|"] && !reading.hidden, before);
  // a row not read yet shows a spinner where its control stands, not a switch drawn off that would read as the device's
  MVConditionRow *dark = rows[@"dark_mode"];
  for (int tries = 0; tries < 100 && !dark.control.window; tries++) MVPump(0.05);
  NSView *darkSpin = [dark valueForKey:@"spin"];
  MVCheck(@"device: a row not read yet shows a spinner in its control's place", dark.unread && dark.control.hiddenOrHasHiddenAncestor && darkSpin && !darkSpin.hidden, nil);
  // the rows come as each is read: one, then the rest
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"conditions": @[listSaid()[@"conditions"][0]]}];
  MVCheck(@"device: a row read stands at once, while the rest are read", !dark.unread && !dark.control.hiddenOrHasHiddenAncestor && darkSpin.hidden && [[pane shown:@"dark_mode"] isEqual:@"off"] && !reading.hidden && rows[@"text_size"].unread, [pane shown:@"dark_mode"]);
  NSMutableDictionary *all = [listSaid() mutableCopy];
  all[@"read"] = @YES;
  [pane show:all];
  MVPump(0.1);
  NSPopUpButton *languages = (NSPopUpButton *)rows[@"locale"].control;
  NSString *english = [[NSLocale localeWithLocaleIdentifier:MVWord(@"en-US")] localizedStringForLocaleIdentifier:@"en-US"];
  // what the shut menu draws, which is not its selected item's title once it is shortened
  NSString * (^shut)(void) = ^{ return ((NSPopUpButtonCell *)languages.cell).menuItem.title ?: @""; };
  MVCheck(@"device: a language and region is chosen from a menu, each by its name in the window's language", reading.hidden && [languages isKindOfClass:NSPopUpButton.class] && [languages.titleOfSelectedItem isEqual:english] && [shut() hasSuffix:@" (US)"] && [[pane shown:@"locale"] isEqual:@"en-US"] && languages.numberOfItems >= 20 && [MVInTurkish(@"en-US") isEqual:@"tr-TR"], [NSString stringWithFormat:@"%@ shut as %@", languages.titleOfSelectedItem, shut()]);
  MVCheck(@"device: each row stands as the device reads it, a scale and a level as a person reads them", [[pane shown:@"dark_mode"] isEqual:@"off"] && [[pane shown:@"text_size"] isEqual:@"1.3"] && [[pane shown:@"network"] isEqual:@"full"] && [[pane shown:@"battery"] isEqual:@"85"] && [[pane shown:@"proxy"] isEqual:@""], [@[[pane shown:@"dark_mode"], [pane shown:@"text_size"], [pane shown:@"network"], [pane shown:@"battery"]] componentsJoinedByString:@"|"]);
  // a field and a menu at a line's end start where each other does, and a label beside one stands whole
  NSArray<NSString *> *lined = @[@"text_size", @"locale", @"color_filter", @"network", @"proxy", @"battery"];
  // the pane's rows on a card for each heading, as a grouped form's: the first row stands in one
  for (int tries = 0; tries < 100 && !viewIdentified(pane, @"condition:dark_mode").window; tries++) MVPump(0.05);
  NSView *card = viewIdentified(pane, @"condition:dark_mode");
  while (card && ![NSStringFromClass(card.class) isEqual:@"MVCardView"]) card = card.superview;
  MVCheck(@"device: its rows stand on a card for each heading", card != nil, nil);
  // the pane shows its rows a row a pass, later on a busy Mac: each stands before it is measured
  for (int tries = 0; tries < 100; tries++) {
    BOOL standing = YES;
    for (NSString *name in lined) standing = standing && viewIdentified(pane, [@"condition:" stringByAppendingString:name]).window;
    if (standing) break;
    MVPump(0.05);
  }
  [pane layoutSubtreeIfNeeded];
  // on this Mac each row takes a few ms of the main thread with its layout: several come in a pass, where one a pass held
  // a simulator's pane unfilled 1.8 s after it opened. Fewer passes than parts: a slow Mac fits fewer in each (20 for 32
  // on a CI runner), and only one a pass is the fault
  for (int tries = 0; tries < 100 && !viewIdentified(pane, @"condition:sms").window; tries++) MVPump(0.05);
  NSInteger steps = [[pane valueForKey:@"_steps"] integerValue];
  MVCheck(@"device: its rows come several a pass where each takes little of it", viewIdentified(pane, @"condition:sms").window && steps > 0 && steps < 33, [NSString stringWithFormat:@"%ld passes for 33 parts", (long)steps]);
  NSMutableArray<NSString *> *edges = [NSMutableArray array];
  NSMutableSet<NSNumber *> *lefts = [NSMutableSet set];
  for (NSString *name in lined) {
    NSView *control = viewIdentified(pane, [@"condition:" stringByAppendingString:name]);
    // a field stands in a plate, which is what a person sees
    NSView *seen = [control isKindOfClass:NSTextField.class] ? control.superview : control;
    double left = round(NSMinX([seen convertRect:seen.bounds toView:pane]));
    [lefts addObject:@(left)];
    [edges addObject:[NSString stringWithFormat:@"%@ %.0f", name, left]];
  }
  NSTextField *language = (NSTextField *)viewSaying(pane, MVWord(@"Language and Region"));
  double needs = [language.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(language.frame), CGFLOAT_MAX)].height;
  MVCheck(@"device: fields and menus share one left edge, and the labels beside them stand whole", lefts.count == 1 && language && NSHeight(language.frame) + 0.5 >= needs, [NSString stringWithFormat:@"%@; Language and Region %.0f high, needs %.0f", [edges componentsJoinedByString:@", "], NSHeight(language.frame), needs]);
  NSString *why = [pane shown:@"call"];
  MVCheck(@"device: what the device cannot do from here stands disabled, with its reason in a person's words", [why isEqual:[@"disabled: " stringByAppendingString:MVWord(@"Only an emulator takes a call from here.")]], why);
  MVCheck(@"device: and what it has none of has no row at all", [[pane shown:@"reduce_transparency"] isEqual:@"absent"] && viewSaying(pane, MVWord(@"Reduce Transparency")).hiddenOrHasHiddenAncestor, [pane shown:@"reduce_transparency"]);
  MVCheck(@"device: a location has nothing to read, and can be set", ![[pane shown:@"location"] hasPrefix:@"disabled"], [pane shown:@"location"]);
  NSTextField *changes = [pane valueForKey:@"_changes"];
  MVCheck(@"device: Put Back All stands ready where something was changed here, and names what goes back", MVFindControl(window.nsWindow.contentView, @"deviceBack").enabled && [changes.stringValue isEqual:MVFormat(@"Changed here: %@", @[MVWord(@"Text Size")])], changes.stringValue);
  // an answer leaves a row that reads as it did as it stands, a foldable's menu its items and all, and sets one that changed
  // whole: what it reads, and that it cannot be changed
  NSDictionary * (^folded)(NSDictionary *) = ^(NSDictionary *network) {
    NSMutableDictionary *said = [listSaid() mutableCopy];
    NSMutableArray *lines = [said[@"conditions"] mutableCopy];
    [lines addObject:@{@"name": @"fold",
                       @"value": @"default (now half_opened)",
                       @"choices": @[@"closed", @"half_opened", @"open", @"rear_display"]}];
    if (network) lines[3] = network;
    said[@"conditions"] = lines;
    return said;
  };
  [pane show:folded(nil)];
  for (int tries = 0; tries < 100 && !viewIdentified(pane, @"condition:fold").window; tries++) MVPump(0.05);
  NSPopUpButton *poses = (NSPopUpButton *)viewIdentified(pane, @"condition:fold");
  NSArray<NSMenuItem *> *items = poses.itemArray;
  [pane show:folded(@{@"name": @"network", @"why": @"The network is held by another program."})];
  BOOL kept = items.count == 4 && poses.numberOfItems == 4;
  for (NSUInteger i = 0; kept && i < items.count; i++) kept = [poses itemAtIndex:(NSInteger)i] == items[i];
  NSString *held = [pane shown:@"network"];
  BOOL whole = [held isEqual:@"disabled: The network is held by another program."] && !MVFindControl(window.nsWindow.contentView, @"condition:network").enabled;
  MVCheck(@"device: an answer sets again only the row that changed, whole", kept && whole, [NSString stringWithFormat:@"%@; kept %d", held, kept]);
  [pane show:listSaid()];
  [sent removeAllObjects];
  // a real click on the switch, through the window's own events, as a person's
  [window pokeClick:@"condition:dark_mode"];
  for (int tries = 0; tries < 100 && !sent.count; tries++) MVPump(0.05);
  MVCheck(@"device: a click on a switch turns it and sends its condition", [sent.firstObject[@"args"] isEqual:(@{@"name": @"dark_mode", @"value": @"on"})] && [[pane shown:@"dark_mode"] isEqual:@"on"], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"dark_mode reads off, as before: nothing changed",
               @"moved": @NO,
               @"conditions": @[@{@"name": @"dark_mode",
                                  @"value": @"off",
                                  @"on": @NO}]}];
  [pane.answer show:@{@"op": @"answer",
                      @"ok": @YES,
                      @"text": @""}];
  [sent removeAllObjects];
  [pane set:@"dark_mode" to:@"on"];
  [pane set:@"text_size" to:@"1.5"];
  NSDictionary *args = sent.firstObject[@"args"];
  MVCheck(@"device: a switch sends its condition by the op's names, once, until its answer comes", sent.count == 1 && [sent[0][@"name"] isEqual:@"deviceSet"] && [args[@"name"] isEqual:@"dark_mode"] && [args[@"value"] isEqual:@"on"] && pane.answer.waiting, sent.description);
  MVCheck(@"device: what a person moved meanwhile is not sent", [[pane shown:@"text_size"] isEqual:@"1.5"], nil);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"dark_mode: on; put back when this session ends, or by restore",
               @"moved": @YES,
               @"conditions": @[@{@"name": @"dark_mode",
                                  @"value": @"on",
                                  @"on": @YES,
                                  @"changed": @YES}]}];
  NSString *done = MVFormat(@"%@ is now %@", @[MVWord(@"Dark Mode"), MVWord(@"On")]);
  MVCheck(@"device: what was done is said in a person's words, and the row reads as the device now does", [pane.answer.said isEqual:done] && [[pane shown:@"dark_mode"] isEqual:@"on"] && !pane.answer.waiting, pane.answer.said);
  MVCheck(@"device: and what was moved meanwhile stands again as the device reads it", [[pane shown:@"text_size"] isEqual:@"1.3"], [pane shown:@"text_size"]);
  [sent removeAllObjects];
  [pane set:@"proxy" to:@""];
  MVCheck(@"device: an empty proxy is none", [sent.firstObject[@"args"][@"value"] isEqual:@"none"], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @NO,
               @"text": @"On a phone, this could cut its connection to this Mac. Change it on the phone."}];
  MVCheck(@"device: a refusal is shown whole, in the Mac's language", [pane.answer.said isEqual:MVWord(@"On a phone, this could cut its connection to this Mac. Change it on the phone.")], pane.answer.said);
  [sent removeAllObjects];
  [pane set:@"sms" to:@""];
  NSString *body = sent.firstObject[@"args"][@"value"];
  MVCheck(@"device: an empty message sends the one its field shows, in the window's language", [body isEqual:MVWord(@"Sent from the window")] && [MVInTurkish(@"Sent from the window") isEqual:@"Pencereden gönderildi"], body);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"an SMS came from +15551234567"}];
  [sent removeAllObjects];
  [pane set:@"location" to:@"41.0082, 28.9784"];
  NSDictionary *place = sent.firstObject[@"args"];
  MVCheck(@"device: a location goes by set_device, as numbers", [sent.firstObject[@"name"] isEqual:@"deviceLocation"] && [place[@"lat"] doubleValue] == 41.0082 && [place[@"lon"] doubleValue] == 28.9784, sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"location: 41.008200, 28.978400"}];
  [sent removeAllObjects];
  [pane set:@"location" to:@"north"];
  MVCheck(@"device: what is no place is refused here, and nothing goes", sent.count == 0 && !pane.answer.waiting && [pane.answer.said isEqual:MVWord(@"Give a latitude and a longitude, such as 41.0082, 28.9784")], pane.answer.said);
  // Route… is one of the pane's last rows, a row a pass
  for (int tries = 0; tries < 100 && !viewIdentified(pane, @"location:route").window; tries++) MVPump(0.05);
  [window pokeClick:@"location:route"];
  // the click goes through the window's own events, later on a busy Mac
  for (int tries = 0; tries < 100 && ![MVLastOpened() isEqual:@"route panel"]; tries++) MVPump(0.05);
  MVCheck(@"device: Route… asks for a GPX file, by a panel that a window kept behind does not open", sent.count == 0 && [MVLastOpened() isEqual:@"route panel"], MVLastOpened());
  NSPopUpButton *filters = (NSPopUpButton *)MVFindControl(window.nsWindow.contentView, @"condition:color_filter");
  MVCheck(@"device: Doze stands as the device holds it, and Battery Saver has a row of its own", [[pane shown:@"doze"] isEqual:@"on"] && [pane shown:@"battery_saver"] != nil, [pane shown:@"doze"]);
  MVCheck(@"device: a tablet's display reads as Tablet, and a still status bar as off", [[pane shown:@"display"] isEqual:@"tablet"] && [[pane shown:@"status_bar"] isEqual:@"off"], [pane shown:@"display"]);
  MVCheck(@"device: the screen reader has a row, and a colour filter a choice of the five", [pane shown:@"voiceover"] != nil && filters.numberOfItems == 5 && [filters.itemArray[2].representedObject isEqual:@"protanopia"], [pane shown:@"voiceover"]);
  MVCheck(@"device: Bold Text is a switch, standing as the device reads it", [[pane shown:@"bold_text"] isEqual:@"on"] && [MVInTurkish(@"Bold Text") isEqual:@"Kalın Metin"], [pane shown:@"bold_text"]);
  [window pokeClick:@"deviceBack"];
  MVPump(0.2);
  MVCheck(@"device: Put Back All sends restore, by a real click", [sent.lastObject[@"name"] isEqual:@"deviceRestore"], sent.description);
  NSMutableArray *back = [NSMutableArray array];
  for (NSDictionary *row in listSaid()[@"conditions"]) {
    NSMutableDictionary *now = [row mutableCopy];
    [now removeObjectForKey:@"changed"];
    [back addObject:now];
  }
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"restored dark_mode: off; text_size: 1.0",
               @"conditions": back}];
  NSString *put = MVFormat(@"Put back: %@", @[[@[MVWord(@"Dark Mode"), MVWord(@"Text Size")] componentsJoinedByString:@", "]]);
  MVCheck(@"device: and says what went back, after which it has nothing to put back", [pane.answer.said isEqual:put] && !MVFindControl(window.nsWindow.contentView, @"deviceBack").enabled, pane.answer.said);
  // presets: the one chosen applied by the op, and what is changed now saved under a name typed, each by a real click
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"presets": @[@{@"name": @"night", @"line": @"dark_mode=on text_size=1.3"}]}];
  [sent removeAllObjects];
  [window pokeClick:@"devicePresetApply"];
  MVPump(0.1);
  MVCheck(@"device: Apply sends the preset chosen to set_device, by name", [sent.lastObject[@"name"] isEqual:@"deviceSet"] && [sent.lastObject[@"args"] isEqual:@{@"name": @"preset", @"value": @"night"}] && pane.answer.waiting, sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"Preset night: dark_mode: on; text_size: 1.3\nskipped: network (a simulator uses the Mac's network)",
               @"conditions": @[@{@"name": @"dark_mode",
                                  @"value": @"on",
                                  @"on": @YES,
                                  @"changed": @YES}]}];
  NSString *applied = MVFormat(@"Applied %@: %@", @[@"night", [NSString stringWithFormat:@"%@ %@", MVWord(@"Dark Mode"), MVWord(@"On")]]);
  MVCheck(@"device: a preset's answer names each condition by its title as it now stands, and what it skipped under it", [pane.answer.said isEqual:applied] && [pane.answer.hint containsString:@"skipped: network"] && [[pane shown:@"dark_mode"] isEqual:@"on"], pane.answer.said);
  [sent removeAllObjects];
  NSTextField *presetName = [pane valueForKey:@"_presetName"];
  presetName.stringValue = @"day";
  [window pokeClick:@"devicePresetSave"];
  MVPump(0.1);
  MVCheck(@"device: Save Current sends the name typed, to save what is changed now", [sent.lastObject[@"args"] isEqual:@{@"name": @"preset", @"title": @"day"}], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"Saved preset day: dark_mode=on"}];
  // as it was before the preset, so that what is put back later is the certificate's alone
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"conditions": @[@{@"name": @"dark_mode",
                                  @"value": @"off",
                                  @"on": @NO}]}];
  [window.nsWindow displayIfNeeded];
  NSScrollView *scroll = (NSScrollView *)[[pane subviews] filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(id view, __unused NSDictionary *b) {
                                                            return [view isKindOfClass:NSScrollView.class];
                                                          }]]
                             .firstObject;
  NSView *page = scroll.documentView;
  MVCheck(@"device: its rows scroll in the room the pane has, as wide as it", scroll && page.frame.size.height > 0 && fabs(page.frame.size.width - scroll.contentView.bounds.size.width) < 1, NSStringFromRect(page.frame));
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"platform": @"ios",
               @"conditions": @[@{@"name": @"text_size", @"value": @"extra-extra-large"}, @{@"name": @"thermal", @"value": @"ThermalStateFair"}, @{@"name": @"bold_text", @"why": @"This can't be changed on an iPhone or iPad from here."}, @{@"name": @"liquid_glass", @"value": @"0.5"}, @{@"name": @"locale", @"value": @"en_TR (languages en-TR, tr-TR)"}]}];
  MVConditionRow *glass = rows[@"liquid_glass"];
  NSString *turkey = [[NSLocale localeWithLocaleIdentifier:MVWord(@"en-US")] localizedStringForLocaleIdentifier:@"en-TR"];
  MVCheck(@"device: Liquid Glass's opacity is a slider that reads as a percent, and a simulator's language by its name", [glass.control isKindOfClass:NSSlider.class] && [glass.state isEqual:MVPercent(50)] && [[pane shown:@"liquid_glass"] isEqual:@"0.5"] && [languages.titleOfSelectedItem isEqual:turkey] && [shut() hasSuffix:@" (TR)"], [NSString stringWithFormat:@"%@ %@ shut as %@", glass.state, languages.titleOfSelectedItem, shut()]);
  [sent removeAllObjects];
  [pane set:@"liquid_glass" to:@"0.3"];
  MVCheck(@"device: a slider sends an opacity as the op takes one, a dot and two places", [sent.firstObject[@"args"] isEqual:(@{@"name": @"liquid_glass", @"value": @"0.30"})], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"liquid_glass: 0.30; put back when this session ends, or by restore",
               @"moved": @YES,
               @"conditions": @[@{@"name": @"liquid_glass",
                                  @"value": @"0.3",
                                  @"changed": @YES}]}];
  MVCheck(@"device: and its answer says the opacity as a percent, by the row's title", [pane.answer.said isEqual:MVFormat(@"%@ is now %@", @[MVWord(@"Liquid Glass Opacity"), MVPercent(30)])], pane.answer.said);
  [sent removeAllObjects];
  [pane set:@"locale" to:@"tr-TR"];
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"locale: tr-TR",
               @"moved": @YES,
               @"conditions": @[@{@"name": @"locale",
                                  @"value": @"tr_TR",
                                  @"changed": @YES}]}];
  NSTextField *localeNote = [rows[@"locale"] valueForKey:@"note"];
  MVCheck(@"device: a language chosen reads as taken, where the device writes it tr_TR, and the line under it names it as the menu shut does", [sent.firstObject[@"args"][@"value"] isEqual:@"tr-TR"] && localeNote.hidden && [[pane shown:@"locale"] isEqual:@"tr-TR"] && [pane.answer.said isEqual:MVFormat(@"%@ is now %@", @[MVWord(@"Language and Region"), shut()])] && [shut() hasSuffix:@" (TR)"], [NSString stringWithFormat:@"%@ | %@ | %@", localeNote.stringValue, pane.answer.said, shut()]);
  // an answer this pane did not ask for, a change asked before it was made or another pane's put back, in its words too
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"Dark_mode: off; put back when this session ends, or by restore; it cannot be kept past the session",
               @"moved": @YES,
               @"conditions": @[@{@"name": @"dark_mode",
                                  @"value": @"off",
                                  @"on": @NO,
                                  @"changed": @YES}]}];
  NSString *unasked = pane.answer.said;
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"restore": @YES,
               @"text": @"Restored dark_mode: on; liquid_glass: 0.5; locale: en_TR (languages en-TR, tr-TR)",
               @"conditions": @[@{@"name": @"dark_mode",
                                  @"value": @"on",
                                  @"on": @YES},
                                @{@"name": @"liquid_glass", @"value": @"0.5"}, @{@"name": @"locale", @"value": @"en_TR (languages en-TR, tr-TR)"}]}];
  NSString *restored = pane.answer.said;
  NSRegularExpression *snake = [NSRegularExpression regularExpressionWithPattern:@"[a-z]+_[a-z]+" options:NSRegularExpressionCaseInsensitive error:nil];
  BOOL plain = ![snake firstMatchInString:unasked options:0 range:NSMakeRange(0, unasked.length)] && ![snake firstMatchInString:restored options:0 range:NSMakeRange(0, restored.length)];
  MVCheck(@"device: an answer it did not ask for is said by the rows' titles, with no condition's id", plain && [unasked isEqual:MVFormat(@"%@ is now %@", @[MVWord(@"Dark Mode"), MVWord(@"Off")])] && [restored hasPrefix:MVFormat(@"Put back: %@", @[@""])], [NSString stringWithFormat:@"%@ | %@", unasked, restored]);
  NSArray *ordered = [pane valueForKey:@"_ordered"];
  NSString *typed = MVDeviceSpoken(@{@"line": @"Putting back autocorrect, 3 of 3"}, ordered)[@"line"], *darkLine = MVDeviceSpoken(@{@"line": @"Putting back dark_mode, 1 of 3"}, ordered)[@"line"];
  MVCheck(@"device: a put back names as it goes only a condition the pane has a row for", [typed isEqual:@"Putting back what changed, 3 of 3"] && [darkLine hasSuffix:@", 1 of 3"] && ![darkLine containsString:@"dark_mode"] && ![darkLine containsString:@"what changed"], [NSString stringWithFormat:@"%@ | %@", typed, darkLine]);
  NSDictionary *trSaid = @{@"ok": @YES,
                           @"then": @"Launch it again"};
  NSString *then = MVDeviceDone(@{@"what": @"deviceSet", @"name": @"locale", @"value": @"tr-TR"}, trSaid, ordered, [NSSet set], [NSSet set])[@"hint"];
  MVCheck(@"device: a language changed says what a person does to see it in an app open", [then isEqual:@"Launch it again"], then);
  MVCheck(@"device: an iPhone's text size stands as read, not as the first size its name ends like", [[pane shown:@"text_size"] isEqual:@"extra-extra-large"] && [[pane shown:@"thermal"] isEqual:@"fair"], [pane shown:@"text_size"]);
  NSString *bold = [pane shown:@"bold_text"];
  MVCheck(@"device: and its Bold Text, which the phone has and appdyno cannot set, stands greyed with why", [bold isEqual:[@"disabled: " stringByAppendingString:MVWord(@"This can't be changed on an iPhone or iPad from here.")]] && !MVFindControl(window.nsWindow.contentView, @"condition:bold_text").enabled, bold);
  MVCheck(@"device: and on iOS an Android row not read stands hidden, and an iOS one stands", [[pane shown:@"sensor"] isEqual:@"absent"] && ![[pane shown:@"liquid_glass"] isEqual:@"absent"], [pane shown:@"liquid_glass"]);
  // a Samsung's own scale, none of the menu's, read 1.1 where the menu's read as percents
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"platform": @"android",
               @"conditions": @[@{@"name": @"text_size", @"value": @"1.1"}]}];
  NSPopUpButton *size = (NSPopUpButton *)MVFindControl(window.nsWindow.contentView, @"condition:text_size");
  MVCheck(@"device: an Android scale none of the menu's is a percent too, and each of the menu's a whole one", [size.titleOfSelectedItem isEqual:MVPercent(110)] && [[pane shown:@"text_size"] isEqual:@"1.1"] && [size.itemTitles containsObject:MVPercent(115)], [size.itemTitles componentsJoinedByString:@"|"]);
  // a foldable lists its own poses, and with no request stands where its hinge is
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"platform": @"android",
               @"conditions": @[@{@"name": @"fold",
                                  @"value": @"default (now half_opened)",
                                  @"choices": @[@"closed", @"half_opened", @"open", @"rear_display"]}]}];
  NSPopUpButton *fold = (NSPopUpButton *)MVFindControl(window.nsWindow.contentView, @"condition:fold");
  MVCheck(@"device: a foldable's row offers the poses the device lists, at the one it reads", fold.numberOfItems == 4 && [[pane shown:@"fold"] isEqual:@"half_opened"] && [fold.titleOfSelectedItem isEqual:MVWord(@"Half Open")], [fold.itemTitles componentsJoinedByString:@"|"]);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"platform": @"android",
               @"conditions": @[@{@"name": @"fold", @"value": @"open"}]}];
  MVCheck(@"device: and the two every foldable has where a device lists none", fold.numberOfItems == 2 && [[pane shown:@"fold"] isEqual:@"open"], [fold.itemTitles componentsJoinedByString:@"|"]);
  // folded by an agent, the window's picture changes shape: the rows the pane shows are asked again
  [window setPicture:CGSizeMake(1080, 2424)];
  [sent removeAllObjects];
  [window setPicture:CGSizeMake(2076, 2152)];
  MVCheck(@"device: a picture of a new shape asks the pane's rows again, as a fold by an agent changes one", sent.count == 1 && [sent.firstObject[@"name"] isEqual:@"deviceList"], sent.description);
  [sent removeAllObjects];
  // a change took seconds to show on a loaded Mac, and one the device did not take only went back
  MVConditionRow *row = [pane valueForKey:@"_rows"][@"text_size"];
  [pane set:@"text_size" to:@"1.5"];
  NSView *spin = [row valueForKey:@"spin"];
  MVCheck(@"device: the row a change is on its way for turns at once, as chosen", !spin.hidden && [[pane shown:@"text_size"] isEqual:@"1.5"], nil);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"text_size reads 1.1, as before: nothing changed",
               @"moved": @NO,
               @"conditions": @[@{@"name": @"text_size", @"value": @"1.1"}]}];
  NSTextField *note = [row valueForKey:@"note"];
  NSString *reads = MVFormat(@"The device reads %@, not %@", @[MVPercent(110), MVPercent(150)]);
  MVCheck(@"device: one the device did not take says so on its row, and the answer that it did not change", spin.hidden && !note.hidden && [note.stringValue isEqual:reads] && [pane.answer.said isEqual:MVFormat(@"%@ did not change: the device reads %@", @[MVWord(@"Text Size"), MVPercent(110)])], note.stringValue);
  [pane set:@"text_size" to:@"1.3"];
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"text_size: 1.3",
               @"moved": @YES,
               @"conditions": @[@{@"name": @"text_size",
                                  @"value": @"1.3",
                                  @"changed": @YES}]}];
  MVCheck(@"device: and one it took clears it", note.hidden && spin.hidden, note.stringValue);
  MVCheckCertificate(window, pane, sent);
}
