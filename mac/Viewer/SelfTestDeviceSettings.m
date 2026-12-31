// The Device pane's own ways through its rows: what the device has none of folded with why under the kind of device it
// is, a filter ⌘F reaches and Esc clears, a change that waits its turn while another is on its way, and the presets in
// the foot; and their times on every row the pane has.
#import "DevicePane.h"
#import "DeviceSaid.h"
#import "FoldButton.h"
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

/// An iOS simulator's read: rows it has, one it cannot change from here, and seven it has none of, each with why.
static NSDictionary *simulatorRead(void) {
  NSArray *none = @[@[@"battery", @"A simulator has no battery to set."], @[@"sensor", @"A simulator has no sensors to set."], @[@"wifi", @"A simulator has no radios. It uses the Mac's network."], @[@"animations", @"iOS has no animation speed setting. Use Reduce Motion."], @[@"fold", @"A simulator does not fold."], @[@"call", @"A simulator cannot take calls."], @[@"sms", @"A simulator cannot take text messages."]];
  NSMutableArray *rows = [@[@{@"name": @"dark_mode",
                              @"value": @"off",
                              @"on": @NO},
                            @{@"name": @"text_size", @"value": @"large"}, @{@"name": @"bold_text",
                                                                            @"value": @"off",
                                                                            @"on": @NO},
                            @{@"name": @"reduce_motion",
                              @"value": @"off",
                              @"on": @NO},
                            // a whole read names each condition, one an earlier read said was absent among them
                            @{@"name": @"reduce_transparency",
                              @"value": @"off",
                              @"on": @NO},
                            @{@"name": @"network", @"why": @"A simulator uses the Mac's network. Slow one app's requests in the Network tab, or the whole Mac with Network Link Conditioner."}, @{@"name": @"location"}] mutableCopy];
  for (NSArray *one in none) [rows addObject:@{@"name": one[0],
                                               @"why": one[1],
                                               @"absent": @YES}];
  return @{@"op": @"answer",
           @"name": @"device",
           @"platform": @"ios",
           @"read": @YES,
           @"conditions": rows};
}

/// Every part of the pane come, as its passes add them.
static void untilWhole(MVDevicePane *pane) {
  MVPumpUntil(3, ^BOOL {
    return ![pane valueForKey:@"_later"] && !MVPassesDue();
  });
}

/// A key as the keyboard sends it, to whatever has the window's keyboard.
static void press(NSWindow *window, NSString *characters, unsigned short code) {
  [window sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil characters:characters charactersIgnoringModifiers:characters isARepeat:NO keyCode:code]];
}

/// The fold: its line counts what the device has none of by its kind, closed until a real click opens it to each by its
/// title with why, and a row of it stands nowhere among the rest.
static void checkFold(MVWindow *window, MVDevicePane *pane) {
  [pane show:simulatorRead()];
  untilWhole(pane);
  NSView *head = [pane valueForKey:@"_foldHead"], *card = [pane valueForKey:@"_foldCard"];
  NSTextField *title = [pane valueForKey:@"_foldTitle"];
  NSString *seven = MVFormat(@"Not on this simulator (%@)", @[@"7"]);
  BOOL among = NO;
  NSDictionary<NSString *, MVConditionRow *> *rows = [pane valueForKey:@"_rows"];
  // a row stands where a person sees it: one hidden in its column stands nowhere, until the column lets it go
  for (NSString *name in @[@"battery", @"wifi", @"call"]) among = among || (rows[name].view.window && !rows[name].view.hiddenOrHasHiddenAncestor);
  MVCheck(@"device: what a simulator has none of stands last, closed under a line that counts it, and among the rest not at all", !head.hiddenOrHasHiddenAncestor && card.hidden && [title.stringValue isEqual:seven] && !among, [NSString stringWithFormat:@"%@, its line %@, %@, %@", title.stringValue, head.hiddenOrHasHiddenAncestor ? @"hidden" : @"shown", card.hidden ? @"closed" : @"open", among ? @"one among the rest" : @"none among the rest"]);
  [window pokeClick:@"deviceFold"];
  MVPumpUntil(1, ^BOOL {
    return !card.hidden;
  });
  NSStackView *lines = [pane valueForKey:@"_foldLines"];
  NSArray<NSTextField *> *first = (NSArray *)[(NSStackView *)lines.arrangedSubviews.firstObject arrangedSubviews];
  NSString *said = [NSString stringWithFormat:@"%@ | %@", first.firstObject.stringValue, first.lastObject.stringValue];
  // in the pane's own order, as the rows above stand: Animations is the first of them there
  MVCheck(@"device: a real click opens it to each by its title, with why", !card.hiddenOrHasHiddenAncestor && lines.arrangedSubviews.count == 7 && [said isEqual:[NSString stringWithFormat:@"%@ | %@", MVWord(@"Animations"), MVWord(@"iOS has no animation speed setting. Use Reduce Motion.")]], said);
  [window pokeClick:@"deviceFold"];
  MVPumpUntil(1, ^BOOL {
    return card.hidden;
  });
  MVCheck(@"device: and a second closes it", card.hidden, nil);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"platform": @"ios",
               @"phone": @YES}];
  NSString *phone = title.stringValue;
  [pane show:@{@"op": @"answer", @"name": @"device", @"platform": @"android"}];
  NSString *emulator = title.stringValue;
  MVCheck(@"device: a phone's and an emulator's are counted under their own word", [phone isEqual:MVFormat(@"Not on this phone (%@)", @[@"7"])] && [emulator isEqual:MVFormat(@"Not on this emulator (%@)", @[@"7"])], [NSString stringWithFormat:@"%@ | %@", phone, emulator]);
  [pane show:simulatorRead()];
}

/// The filter: ⌘F puts the keyboard in it, what a person types keeps the rows that name it, a heading keeps its section
/// whole, what the fold holds comes open, and Esc clears it to every row again.
static void checkFilter(MVWindow *window, MVDevicePane *pane) {
  NSSearchField *filter = [pane valueForKey:@"_filter"];
  [window showPane:MVPaneDevice];
  BOOL found = window.inspector.canFind;
  [window.inspector find];
  id typing = window.nsWindow.firstResponder;
  BOOL keyed = found && [typing isKindOfClass:NSTextView.class] && [(NSTextView *)typing delegate] == (id)filter;
  MVConditionRow *bold = [pane valueForKey:@"_rows"][@"bold_text"], *dark = [pane valueForKey:@"_rows"][@"dark_mode"];
  // the first word of Bold Text, in the window's language, a key at a time
  NSString *word = [bold.title componentsSeparatedByString:@" "].firstObject.lowercaseString;
  for (NSUInteger at = 0; at < word.length; at++) press(window.nsWindow, [word substringWithRange:NSMakeRange(at, 1)], 0);
  // a search field sends what is typed once the typing pauses
  MVPumpUntil(2, ^BOOL {
    return !dark.view.window;
  });
  BOOL kept = bold.view.window && !bold.view.hiddenOrHasHiddenAncestor && !dark.view.window;
  MVCheck(@"device: ⌘F puts the keyboard in the filter, and what is typed keeps the rows that name it", keyed && kept, [NSString stringWithFormat:@"keyboard in it %d, “%@”: Bold Text %d, Dark Mode %d", keyed, filter.stringValue, bold.view.window != nil, dark.view.window != nil]);
  filter.stringValue = MVWord(@"Accessibility");
  [filter sendAction:filter.action to:filter.target];
  MVConditionRow *motion = [pane valueForKey:@"_rows"][@"reduce_motion"];
  MVCheck(@"device: a heading typed keeps its section whole", motion.view.window && bold.view.window && !dark.view.window, nil);
  filter.stringValue = MVWord(@"Battery");
  [filter sendAction:filter.action to:filter.target];
  NSView *card = [pane valueForKey:@"_foldCard"];
  NSTextField *title = [pane valueForKey:@"_foldTitle"];
  MVCheck(@"device: one the fold holds comes open, counted alone", !card.hidden && [title.stringValue isEqual:MVFormat(@"Not on this simulator (%@)", @[@"1"])], title.stringValue);
  // in capitals: a heading, a row and one the fold holds, each with an i, which Turkish's own rules keep from an I
  BOOL (^capitals)(NSString *, NSView *) = ^BOOL(NSString *words, NSView *found) {
    filter.stringValue = words.uppercaseString;
    [filter sendAction:filter.action to:filter.target];
    return found.window && !found.hiddenOrHasHiddenAncestor;
  };
  BOOL heading = capitals(MVWord(@"Accessibility"), motion.view), row = capitals(MVConditionTitle(@"location"), [[pane valueForKey:@"_rows"][@"location"] view]), folded = capitals(MVConditionTitle(@"wifi"), card);
  MVCheck(@"device: a heading, a row and one the fold holds are found in capitals too", heading && row && folded, [NSString stringWithFormat:@"heading %d, row %d, fold %d", heading, row, folded]);
  // Doze, an emulator's row, stands hidden on a simulator: its section stands with nothing to show
  filter.stringValue = MVWord(@"Doze");
  [filter sendAction:filter.action to:filter.target];
  MVEmptyState *none = [pane valueForKey:@"_none"];
  NSTextField *hardware = nil;
  for (NSDictionary *section in [pane valueForKey:@"_sections"])
    if ([[section[@"heading"] stringValue] isEqual:MVWord(@"Hardware")]) hardware = section[@"heading"];
  MVCheck(@"device: and what none it shows holds says so, another platform's row among them", !none.isHiddenOrHasHiddenAncestor && hardware && hardware.hidden && [none.title.stringValue isEqual:MVFormat(@"No setting matches “%@”", @[MVWord(@"Doze")])], none.title.stringValue);
  [window.nsWindow makeFirstResponder:filter];
  press(window.nsWindow, @"\x1b", kVK_Escape);
  MVPumpUntil(1, ^BOOL {
    return dark.view.window != nil;
  });
  MVCheck(@"device: Esc clears it to every row again", !filter.stringValue.length && dark.view.window && none.isHiddenOrHasHiddenAncestor && card.hidden, filter.stringValue);
}

/// A change asked while another is on its way: sent once that is answered, its row waiting with a spinner and what the
/// person chose, the last of two kept, the rest of the rows taking changes; a refusal stays on its row.
static void checkQueue(MVDevicePane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSDictionary<NSString *, MVConditionRow *> *rows = [pane valueForKey:@"_rows"];
  // nothing on its way from the checks before
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @""}];
  [sent removeAllObjects];
  [pane set:@"dark_mode" to:@"on"];
  [pane set:@"text_size" to:@"extra-large"];
  [pane set:@"text_size" to:@"extra-extra-large"];
  NSView *spin = [rows[@"text_size"] valueForKey:@"spin"];
  BOOL waits = sent.count == 1 && rows[@"text_size"].pending && !spin.hidden && !rows[@"text_size"].control.enabled && [[pane shown:@"text_size"] isEqual:@"extra-extra-large"];
  MVCheck(@"device: a change asked while another is on its way waits on its row, as chosen, and the rest take changes", waits && rows[@"bold_text"].control.enabled, sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"dark_mode: on",
               @"moved": @YES,
               @"conditions": @[@{@"name": @"dark_mode",
                                  @"value": @"on",
                                  @"on": @YES,
                                  @"changed": @YES}]}];
  MVCheck(@"device: and goes once that is answered, the last of two asked", sent.count == 2 && [sent[1][@"args"] isEqual:(@{@"name": @"text_size", @"value": @"extra-extra-large"})] && [[pane shown:@"dark_mode"] isEqual:@"on"] && pane.answer.waiting, sent.description);
  [pane set:@"bold_text" to:@"on"];
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @NO,
               @"text": @"The device did not answer."}];
  NSTextField *note = [rows[@"text_size"] valueForKey:@"note"];
  MVCheck(@"device: a refusal with a change behind it stays on its own row", sent.count == 3 && !note.hidden && [note.stringValue isEqual:MVWord(@"The device did not answer.")] && !rows[@"text_size"].pending, note.stringValue);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"bold_text: on",
               @"moved": @YES,
               @"conditions": @[@{@"name": @"bold_text",
                                  @"value": @"on",
                                  @"on": @YES,
                                  @"changed": @YES}]}];
  MVCheck(@"device: and the last answered leaves nothing waiting", !pane.answer.waiting && !rows[@"bold_text"].pending && [[pane shown:@"bold_text"] isEqual:@"on"], pane.answer.said);
}

/// The presets in the foot: one chosen from the menu is set, and Save Current… asks a name in a popover, Save by a real
/// click saving it.
static void checkPresets(MVDevicePane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"presets": @[@{@"name": @"night", @"line": @"dark_mode=on text_size=1.3"}]}];
  NSPopUpButton *presets = [pane valueForKey:@"_presets"];
  NSArray *titles = [presets.itemTitles subarrayWithRange:NSMakeRange(0, 2)];
  [sent removeAllObjects];
  [presets.menu performActionForItemAtIndex:1];
  MVCheck(@"device: a preset chosen from the menu beside Restore All is set by set_device, by name", [titles isEqual:(@[MVWord(@"Presets"), @"night"])] && [sent.lastObject[@"name"] isEqual:@"deviceSet"] && [sent.lastObject[@"args"] isEqual:(@{@"name": @"preset", @"value": @"night"})] && pane.answer.waiting, sent.description);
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
  [presets.menu performActionForItemAtIndex:[presets.menu indexOfItemWithRepresentedObject:@"devicePresetSaveCurrent"]];
  NSPopover *saving = [pane valueForKey:@"_saving"];
  NSTextField *name = [pane valueForKey:@"_presetName"];
  MVPumpUntil(1, ^BOOL {
    return saving.shown;
  });
  BOOL asked = saving.shown && name.window;
  name.stringValue = @"day";
  NSWindow *popover = name.window;
  MVClickControl(popover, MVFindControl(popover.contentView, @"devicePresetSave"), @"devicePresetSave");
  MVPumpUntil(1, ^BOOL {
    return sent.count > 0 && !saving.shown;
  });
  MVCheck(@"device: Save Current… asks a name in a popover, and Save by a real click saves what is changed now under it", asked && [sent.lastObject[@"args"] isEqual:(@{@"name": @"preset", @"title": @"day"})] && !saving.shown, sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"Saved preset day: dark_mode=on"}];
}

/// What a fold's action reached: how many times, from whom, the state it found the fold in, and the state it sets it to
/// where it sets one.
@interface MVFoldHeard : NSObject
@property(nonatomic) NSInteger times, seen, sets;
@property(nonatomic, weak) id sender;
@end

@implementation MVFoldHeard
- (void)turned:(NSButton *)sender {
  self.times++;
  self.sender = sender;
  self.seen = sender.state;
  if (self.sets >= 0) sender.state = self.sets;
}
@end

/// The fold's chevron as a key and VoiceOver press it: each press turns it once and sends once, from itself, heard as it
/// turned to; one whose target sets its state is not turned past it; disabled or hidden, a press does nothing.
static void checkFoldPress(void) {
  MVFoldHeard *heard = [MVFoldHeard new];
  heard.sets = -1;
  MVFoldButton *fold = [MVFoldButton foldNamed:@"trialFold" target:heard action:@selector(turned:)];
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(MVOffscreenAt, MVOffscreenAt, 100, 100) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  [window.contentView addSubview:fold];
  BOOL took = [fold accessibilityPerformPress];
  MVCheck(@"fold button: VoiceOver's press turns it once and sends once, from itself, and it is heard as a disclosure triangle opened", took && heard.times == 1 && heard.sender == fold && fold.state == NSControlStateValueOn && fold.isAccessibilityExpanded && [fold.accessibilityRole isEqual:NSAccessibilityDisclosureTriangleRole], [NSString stringWithFormat:@"%ld sent, state %ld", (long)heard.times, (long)fold.state]);
  [fold performClick:nil];
  MVCheck(@"fold button: a key's press turns it back once, heard closed", heard.times == 2 && heard.sender == fold && fold.state == NSControlStateValueOff && !fold.isAccessibilityExpanded, [NSString stringWithFormat:@"%ld sent, state %ld", (long)heard.times, (long)fold.state]);
  // a target that keeps it closed, as a card told it is folded does
  heard.sets = NSControlStateValueOff;
  [fold performClick:nil];
  MVCheck(@"fold button: one whose target sets its state stands as the target set it, turned once before its action and not after", heard.times == 3 && heard.seen == NSControlStateValueOn && fold.state == NSControlStateValueOff, [NSString stringWithFormat:@"%ld sent, state %ld", (long)heard.times, (long)fold.state]);
  heard.sets = -1;
  fold.enabled = NO;
  [fold performClick:nil];
  BOOL refused = ![fold accessibilityPerformPress];
  fold.enabled = YES;
  fold.hidden = YES;
  [fold performClick:nil];
  MVCheck(@"fold button: disabled or hidden, a press does nothing", refused && heard.times == 3 && fold.state == NSControlStateValueOff, [NSString stringWithFormat:@"%ld sent, state %ld", (long)heard.times, (long)fold.state]);
}

void MVCheckDeviceSettings(MVWindow *window, MVDevicePane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkFold(window, pane);
  checkFoldPress();
  checkFilter(window, pane);
  checkQueue(pane, sent);
  checkPresets(pane, sent);
}

void MVCheckDeviceSpeed(void) {
  // the slowest of three runs at -O2 on this Mac and a fifth, rounded up (40.9 and 20.3 ms): the fold's by a posted
  // click, which AppKit's disclosure triangle held 170 ms, 145 of them its own press
  const double filterMs = 50, foldMs = 25;
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"device speed",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  [window showPane:MVPaneDevice];
  MVDevicePane *pane = window.inspector.device;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane show:simulatorRead()];
  untilWhole(pane);
  NSSearchField *filter = [pane valueForKey:@"_filter"];
  NSMutableArray<NSString *> *each = [NSMutableArray array];
  double typed = 0;
  // as a person types a word, then clears it: every row the pane has, its sections and the fold placed again each time
  for (NSString *words in @[@"t", @"te", @"tex", @"text", @""]) {
    double ms = MVShownMs(window.nsWindow, ^{
      filter.stringValue = words;
      [filter sendAction:filter.action to:filter.target];
    });
    typed = MAX(typed, ms);
    [each addObject:[NSString stringWithFormat:@"“%@” %.1f", words, ms]];
  }
  // a person's first click as the other checks post one, the gate and then a down and an up, until the up is handled;
  // the pane's own pass beside it, its state turned and its action sent, and a key's press, as Space gives one
  NSWindow *shown = window.nsWindow;
  NSButton *open = [pane valueForKey:@"_foldOpen"];
  NSView *card = [pane valueForKey:@"_foldCard"];
  void (^turn)(void) = ^{
    [open setNextState];
    [open sendAction:open.action to:open.target];
  };
  double opened = MVShownMs(shown, ^{
    MVClickControl(shown, open, @"deviceFold");
  });
  BOOL came = !card.hidden;
  turn();
  double own = MVShownMs(shown, turn);
  turn();
  double pressed = MVShownMs(shown, ^{
    [open performClick:nil];
  });
  MVJudgeTime(@"speed: the Device pane's every row filtered as a person types", typed < filterMs, [NSString stringWithFormat:@"%.1f ms, its slowest (budget %.0f ms): %@", typed, filterMs, [each componentsJoinedByString:@", "]]);
  MVJudgeTime(@"speed: the Device pane's fold opened by a click to what the device has none of", came && opened < foldMs && pressed < kStallMs, [NSString stringWithFormat:@"%.1f ms%@ (budget %.0f ms): its own pass %.1f, a key's press %.1f (at most %.0f)", opened, came ? @"" : @", not opened", foldMs, own, pressed, kStallMs]);
  [window.nsWindow orderOut:nil];
}

void MVSweepDevice(MVWindow *window) {
  [window showPane:MVPaneDevice];
  MVDevicePane *pane = window.inspector.device;
  untilWhole(pane);
  NSButton *fold = [pane valueForKey:@"_foldOpen"];
  NSView *card = [pane valueForKey:@"_foldCard"];
  NSClipView *clip = card.enclosingScrollView.contentView;
  NSPoint top = clip.bounds.origin;
  [fold performClick:nil];
  // the fold stands at the rows' foot: pictured opened where a person scrolls to it, then the rows back at their top
  [pane layoutSubtreeIfNeeded];
  [card scrollRectToVisible:card.bounds];
  MVSweepLook(window.nsWindow, @"window: device, what it has none of opened");
  [fold performClick:nil];
  [clip scrollToPoint:top];
  [card.enclosingScrollView reflectScrolledClipView:clip];
  NSSearchField *filter = [pane valueForKey:@"_filter"];
  filter.stringValue = MVWord(@"Text");
  [filter sendAction:filter.action to:filter.target];
  MVSweepLook(window.nsWindow, @"window: device, filtered");
  filter.stringValue = @"";
  [filter sendAction:filter.action to:filter.target];
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"presets": @[@{@"name": @"night", @"line": @"dark_mode=on text_size=1.3"}]}];
  NSPopUpButton *presets = [pane valueForKey:@"_presets"];
  // a window too narrow for its Inspector shows no pane, and a popover stands under nothing out of sight
  if (presets.isHiddenOrHasHiddenAncestor || NSIsEmptyRect(presets.visibleRect)) return;
  // a popover grows in as it shows: its picture waits until it says it stands whole, or it is a part of its window
  __block BOOL whole = NO;
  id stood = [NSNotificationCenter.defaultCenter addObserverForName:NSPopoverDidShowNotification
                                                             object:nil
                                                              queue:nil
                                                         usingBlock:^(__unused NSNotification *note) {
                                                           whole = YES;
                                                         }];
  [presets.menu performActionForItemAtIndex:[presets.menu indexOfItemWithRepresentedObject:@"devicePresetSaveCurrent"]];
  NSPopover *saving = [pane valueForKey:@"_saving"];
  NSTextField *name = [pane valueForKey:@"_presetName"];
  if (MVPumpUntil(2, ^BOOL {
        return whole && saving.shown && name.window;
      })) {
    // AppKit keeps a popover within a screen's width, and the window it points from is kept far past one: it stands
    // over its button again, where a person has it, so that its picture has its window under it
    NSRect button = [presets.window convertRectToScreen:[presets convertRect:presets.bounds toView:nil]];
    [name.window setFrameOrigin:NSMakePoint(round(NSMidX(button) - NSWidth(name.window.frame) / 2), NSMinY(name.window.frame))];
    MVSweepLook(name.window, @"popover: save a device preset");
  } else MVSweepMissing(@"popover: save a device preset");
  [NSNotificationCenter.defaultCenter removeObserver:stood];
  [saving close];
}
