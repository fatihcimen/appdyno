// The agent on a device, at the device's foot: who it is and what it did last, the device taken over and handed back, and
// a word left for it. In a window kept behind, with what the parent tells handed to its stage, in both languages.
#import "SelfTestAgent.h"
#import "AgentStrip.h"
#import "SelfTest.h"
#import "Timeline.h"
#import "WindowParts.h"
#import "Words.h"

static const double kCalledAt = 1700000000000;

static NSDictionary *call(NSString *said) {
  return @{@"calls": @[@{@"at": @(kCalledAt),
                         @"ms": @120,
                         @"ok": @YES,
                         @"said": said,
                         @"client": @"Acme Agent"}]};
}

/// A tap that failed, `why`, at the element `on`.
static NSDictionary *failed(NSString *on, NSString *why) {
  return @{@"calls": @[@{@"at": @(kCalledAt),
                         @"ms": @120,
                         @"ok": @NO,
                         @"said": @"Could not tap “%@”",
                         @"on": on,
                         @"failure": why,
                         @"client": @"Acme Agent"}]};
}

static NSDictionary *note(NSString *text, BOOL read) {
  NSMutableDictionary *note = [@{@"id": @"n1",
                                 @"text": text,
                                 @"at": @(MVNowMs())} mutableCopy];
  if (read) [note addEntriesFromDictionary:@{@"read": @(MVNowMs()),
                                             @"by": @"Acme Agent"}];
  return @{@"notes": @[note]};
}

static NSMenuItem *_Nullable itemNamed(MVWindow *window, NSString *name) {
  NSMenu *menu = [NSMenu new];
  MVFillDeviceMenu(menu, @[@"home"]);
  NSInteger at = [menu indexOfItemWithRepresentedObject:name];
  if (at < 0) return nil;
  NSMenuItem *item = [menu itemAtIndex:at];
  item.enabled = [(id)window validateUserInterfaceItem:item];
  return item;
}

static BOOL seen(MVAgentStrip *strip, NSString *name) {
  NSView *part = MVViewNamed(strip, name);
  return part && !part.isHiddenOrHasHiddenAncestor && NSWidth(part.frame) > 0 && NSContainsRect(NSInsetRect(strip.bounds, -0.5, -0.5), [part convertRect:part.bounds toView:strip]);
}

static NSRect inStage(MVWindow *window, NSString *key) {
  NSView *part = [window valueForKey:key], *stage = [window valueForKey:@"_stage"];
  return [part convertRect:part.bounds toView:stage];
}

/// It comes with an agent's first call, under the device, and goes some minutes past its last.
static void checkComes(MVStage *stage, MVWindow *window, NSString *in) {
  NSRect alone = inStage(window, @"_frame");
  [stage handle:@"activity" message:call(@"Tapped Old")];
  MVCheck([@"agent: what a device kept from before brings no agent to its foot" stringByAppendingString:in], !window.agentStrip || window.agentStrip.hidden, nil);
  [stage handle:@"agent"
        message:@{@"driving": @YES,
                  @"tool": @"tap",
                  @"client": @"Acme Agent"}];
  MVAgentStrip *strip = window.agentStrip;
  NSString *first = strip.line;
  [stage handle:@"apps" message:@{@"apps": @[@{@"id": @"dev.acme.shop", @"name": @"Shop"}]}];
  [stage handle:@"activity" message:call(@"Launched dev.acme.shop")];
  MVPump(0.05);
  NSRect at = strip.frame, device = inStage(window, @"_frame");
  MVCheck([@"agent: who is on the device and what it did last stand under it, an app by its name" stringByAppendingString:in], !strip.hidden && [strip.title isEqual:@"Acme Agent"] && [first isEqual:MVWord(@"Working on this device")] && [strip.line containsString:@"Shop"] && ![strip.line containsString:@"dev."], [NSString stringWithFormat:@"%@ | %@ | %@", strip.title, first, strip.line]);
  NSArray<NSString *> *words = [MVWindowParts(window.nsWindow) valueForKey:@"text"];
  MVCheck([@"agent: what is told of the window's words has these two, drawn by a button with no title" stringByAppendingString:in], [words containsObject:[NSString stringWithFormat:@"%@\n%@", strip.title, strip.line]], [words componentsJoinedByString:@"|"]);
  MVCheck([@"agent: it covers no part of the device, which makes room for it" stringByAppendingString:in], NSMinY(device) >= NSMaxY(at) && NSMinY(at) >= 8 && NSHeight(device) < NSHeight(alone) && fabs(NSMidX(at) - NSMidX(device)) <= 1, [NSString stringWithFormat:@"%@ over %@, alone %@", NSStringFromRect(device), NSStringFromRect(at), NSStringFromRect(alone)]);
  NSButton *leave = (NSButton *)MVFindControl(strip, @"agentTell");
  MVCheck([@"agent: Take Over and Leave Note are at hand by their words, and no Hand Back" stringByAppendingString:in], seen(strip, @"agentTake") && seen(strip, @"agentTell") && !seen(strip, @"agentTellMark") && [leave.title isEqual:MVWord(@"Leave Note…")] && !seen(strip, @"agentBack") && !seen(strip, @"agentNoteDrop"), nil);
  // the strip is as wide whatever it says: what does not fit goes, when it was first and why after that
  BOOL turkish = MVTurkish();
  NSString *when = [@" · " stringByAppendingString:[NSDateFormatter localizedStringFromDate:[NSDate dateWithTimeIntervalSince1970:kCalledAt / 1000] dateStyle:NSDateFormatterNoStyle timeStyle:NSDateFormatterMediumStyle]];
  NSString *why = turkish ? @": ekranda yok" : @": not on the screen";
  // short enough for the longest clock there is, 12 hours and of six digits
  NSString *pressed = turkish ? @"“Pay” öğesine dokunamadı" : @"Could not tap “Pay”";
  NSString *cut = turkish ? @"“the details of the deliv…” öğesine dokunamadı" : @"Could not tap “the details of the deliv…”";
  NSString *element = @"the details of the delivery to the office on the third floor";
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:strip.line];
  // a bit for each call that has the mark of one that failed
  int failures = [[MVFindControl(strip, @"agentWords") valueForKey:@"hasFailed"] intValue];
  for (NSString *on in @[@"Pay", @"Continue to payment", element]) {
    [stage handle:@"activity" message:failed(on, @"Not on the screen")];
    MVPump(0.05);
    [lines addObject:strip.line];
    if ([[MVFindControl(strip, @"agentWords") valueForKey:@"hasFailed"] boolValue]) failures |= 1 << (lines.count - 1);
  }
  NSString *whole = MVFindControl(strip, @"agentWords").toolTip;
  MVCheck([@"agent: a call says when where that fits, one that failed what it could not do and why, and an element of many words is cut, never what became of it" stringByAppendingString:in], [lines[0] hasSuffix:when] && [lines[1] isEqual:[@[pressed, why, when] componentsJoinedByString:@""]] && [lines[2] isEqual:[[pressed stringByReplacingOccurrencesOfString:@"Pay" withString:@"Continue to payment"] stringByAppendingString:why]] && [lines[3] isEqual:cut], [lines componentsJoinedByString:@" | "]);
  MVCheck([@"agent: a call that failed has its mark, and Leave Note stands by its mark where its words would cut the line, and stays so" stringByAppendingString:in], failures == 14 && seen(strip, @"agentTellMark") && !seen(strip, @"agentTell"), [NSString stringWithFormat:@"%d", failures]);
  MVCheck([@"agent: all of it stands under the pointer" stringByAppendingString:in], [whole containsString:element] && [whole containsString:why] && [whole hasSuffix:when], whole);
  [window showPane:MVPaneLogs];
  [MVFindControl(strip, @"agentWords") performClick:nil];
  MVCheck([@"agent: a click on what it did opens all it did" stringByAppendingString:in], window.inspector.chosen == MVPaneActivity, nil);
  NSRect stood = inStage(window, @"_frame");
  [stage handle:@"agent" message:@{@"driving": @NO}];
  MVCheck([@"agent: between two of its turns it stays, with what it did last, and the device keeps its size" stringByAppendingString:in], !strip.hidden && [strip.title isEqual:@"Acme Agent"] && [strip.line isEqual:lines[3]] && NSEqualRects(stood, inStage(window, @"_frame")), strip.line);
  [strip forget];
  MVCheck([@"agent: minutes after its last call it goes, and the device has its room again" stringByAppendingString:in], strip.hidden && strip.room == 0 && NSHeight(inStage(window, @"_frame")) == NSHeight(alone), NSStringFromRect(inStage(window, @"_frame")));
}

/// `color` as it reads in the look of `view`.
static BOOL isColor(CGColorRef _Nullable is, NSColor *color, NSView *view) {
  return is && CGColorEqualToColor(is, MVColorIn(view, color).CGColor);
}

/// The strip has a body of its own over the stage, in each look: a ground, an edge in the ring's colour and a shadow; and
/// a tile that says who.
static void checkBody(MVStage *stage, MVWindow *window, NSString *in) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  void (^say)(NSDictionary *) = ^(NSDictionary *agent) {
    [stage handle:@"agent" message:agent];
  };
  NSDictionary *driving = @{@"driving": @YES,
                            @"tool": @"tap",
                            @"client": @"Acme Agent"};
  say(driving);
  MVAgentStrip *strip = window.agentStrip;
  NSView *card = MVViewNamed(strip, @"agentCard"), *tile = MVViewNamed(strip, @"agentTile");
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    window.nsWindow.appearance = [NSAppearance appearanceNamed:look];
    BOOL dark = [look isEqual:NSAppearanceNameDarkAqua];
    for (NSNumber *strong in @[@NO, @YES])
      for (NSNumber *taken in @[@NO, @YES]) {
        MVTestStrongContrast(strong.boolValue);
        [stage handle:@"taken" message:@{@"on": taken}];
        card.needsDisplay = YES;
        MVPump(0.05);
        CALayer *body = card.layer;
        NSColor *ring = [taken.boolValue ? MVAccent() : MVAgent() colorWithAlphaComponent:0.55], *ground = [NSColor colorWithSRGBRed:dark ? 0x2F / 255.0 : 1 green:dark ? 0x31 / 255.0 : 1 blue:dark ? 0x39 / 255.0 : 1 alpha:1];
        BOOL stands = isColor(body.backgroundColor, ground, card) && isColor(body.borderColor, strong.boolValue ? MVCardEdge() : ring, card) && body.borderWidth == 1.5 && body.cornerRadius == 14 && fabs(body.shadowOpacity - (dark ? 0.45 : 0.14)) < 0.001 && body.shadowPath && !body.masksToBounds;
        if (!stands) [wrong addObject:[NSString stringWithFormat:@"%@%@%@: %@ edge %@ shadow %.2f shape %d cut %d", look, strong.boolValue ? @" strong" : @"", taken.boolValue ? @" taken" : @"", [NSColor colorWithCGColor:body.backgroundColor], [NSColor colorWithCGColor:body.borderColor], body.shadowOpacity, body.shadowPath != nil, body.masksToBounds]];
        if (![[tile valueForKey:@"shows"] isEqual:taken.boolValue ? @"person" : @"A"]) [wrong addObject:[NSString stringWithFormat:@"tile %@", [tile valueForKey:@"shows"]]];
      }
    MVTestStrongContrast(-1);
  }
  window.nsWindow.appearance = nil;
  MVCheck([@"agent: the strip has a ground, an edge in the ring's colour and a shadow in each look, an ink edge for more contrast, and a tile that says who" stringByAppendingString:in], !wrong.count, [wrong componentsJoinedByString:@"; "]);
  [stage handle:@"taken" message:@{@"on": @NO}];
  MVPump(0.05);
  NSSize size = strip.frame.size;
  MVCheck([@"agent: the strip is 520 wide and 48 high, just over the timeline's line" stringByAppendingString:in], size.width == 520 && size.height == 48 && NSMinY(strip.frame) == window.timeline.top && window.timeline.top <= 24 && NSWidth(tile.frame) == 28 && NSHeight(tile.frame) == 28, NSStringFromRect(strip.frame));
  NSString *finder = @"/System/Library/CoreServices/Finder.app";
  NSMutableDictionary *app = [driving mutableCopy];
  app[@"app"] = finder;
  say(app);
  NSString *icon = [tile valueForKey:@"shows"];
  // away, it is still that agent's; and another that comes with no app has its letter
  say(@{@"driving": @NO});
  NSString *away = [tile valueForKey:@"shows"];
  say(@{@"driving": @YES,
        @"tool": @"tap",
        @"client": @"another"});
  MVCheck([@"agent: a client whose app is on this Mac has its icon, one with none its first letter" stringByAppendingString:in], [icon isEqual:finder] && [away isEqual:finder] && [[tile valueForKey:@"shows"] isEqual:@"A"], [NSString stringWithFormat:@"%@ %@ %@", icon, away, [tile valueForKey:@"shows"]]);
  say(@{@"driving": @NO});
  [strip forget];
}

/// Taken over by the strip, by the menu and its key, and handed back.
static void checkTaken(MVStage *stage, MVWindow *window, NSMutableArray<NSDictionary *> *sent, NSString *in) {
  NSMenuItem *item = itemNamed(window, @"takeOver");
  MVCheck([@"agent: the Device menu has Take Over, on a key of its own, with no agent there too" stringByAppendingString:in], item.enabled && [item.title isEqual:MVWord(@"Take Over")] && [item.keyEquivalent isEqual:@"t"] && item.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagControl), item.title);
  [stage handle:@"agent"
        message:@{@"driving": @YES,
                  @"tool": @"tap",
                  @"client": @"Acme Agent"}];
  MVAgentStrip *strip = window.agentStrip;
  [sent removeAllObjects];
  [MVFindControl(strip, @"agentTake") performClick:nil];
  MVCheck([@"agent: Take Over asks the parent, which says when the device is taken" stringByAppendingString:in], [sent isEqual:@[@{@"op": @"control", @"name": @"takeOver"}]] && !strip.taken, sent.description);
  [stage handle:@"taken" message:@{@"on": @YES}];
  MVPump(0.05);
  CAShapeLayer *ring = [[window valueForKey:@"_frame"] valueForKey:@"_ring"];
  MVCheck([@"agent: a device taken over says so at its foot, with Hand Back alone" stringByAppendingString:in], strip.taken && [strip.title isEqual:MVWord(@"You have the device")] && [strip.line isEqual:MVFormat(@"%@ waits meanwhile", @[@"Acme Agent"])] && seen(strip, @"agentBack") && !seen(strip, @"agentTake") && seen(strip, @"agentTell"), [NSString stringWithFormat:@"%@ | %@", strip.title, strip.line]);
  MVCheck([@"agent: the ring and a screen reader say it too, and the capsule only how the device is" stringByAppendingString:in], [window.line.stringValue isEqual:@"Live"] && window.line.tone == MVToneLive && isColor(ring.strokeColor, MVOnBlack(MVAccent()), window.screenView) && [MVLastAnnounced() isEqual:MVWord(@"You have the device")], [NSString stringWithFormat:@"%@ | %@", window.line.stringValue, MVLastAnnounced()]);
  MVToolbar *bar = window.bar;
  NSToolbarItem *button = [bar toolbar:bar.toolbar itemForItemIdentifier:@"takeOver" willBeInsertedIntoToolbar:YES];
  [button validate];
  MVCheck([@"agent: put on the toolbar by a person, its button says what it does now" stringByAppendingString:in], [@[button.label, button.view.toolTip, button.view.accessibilityLabel] isEqual:@[MVWord(@"Hand Back"), MVWord(@"Hand Back"), MVWord(@"Hand Back")]], [NSString stringWithFormat:@"%@ | %@", button.label, button.view.toolTip]);
  item = itemNamed(window, @"takeOver");
  [sent removeAllObjects];
  [window control:item];
  [MVFindControl(strip, @"agentBack") performClick:nil];
  NSDictionary *back = @{@"op": @"control", @"name": @"handBack"};
  MVCheck([@"agent: the menu's item then hands it back, as the strip's button does" stringByAppendingString:in], [item.title isEqual:MVWord(@"Hand Back")] && [sent isEqual:(@[back, back])], [NSString stringWithFormat:@"%@ %@", item.title, sent]);
  [stage handle:@"agent" message:@{@"driving": @NO}];
  [strip forget];
  MVCheck([@"agent: it stays as long as a person has the device, whoever left" stringByAppendingString:in], !strip.hidden && [strip.line isEqual:MVWord(@"Agents wait meanwhile")], strip.line);
  [stage handle:@"taken" message:@{@"on": @NO}];
  MVCheck([@"agent: handed back with no agent there, it goes" stringByAppendingString:in], strip.hidden && !strip.taken && [MVLastAnnounced() isEqual:MVWord(@"Handed back")], MVLastAnnounced());
}

/// A word for the agent: typed at its button or by the menu, taken back while it waits, and read.
static void checkNote(MVStage *stage, MVWindow *window, NSMutableArray<NSDictionary *> *sent, NSString *in) {
  NSMenuItem *item = itemNamed(window, @"tellAgent");
  MVCheck([@"agent: the Device menu has Leave the Agent a Note, on a key of its own" stringByAppendingString:in], item.enabled && [item.title isEqual:MVWord(@"Leave the Agent a Note…")] && [item.keyEquivalent isEqual:@"m"] && item.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagControl), item.title);
  [window control:item];
  MVAgentStrip *strip = window.agentStrip;
  MVPump(0.05);
  NSTextField *field = strip.field;
  NSButton *send = MVFindControl(field.window.contentView, @"agentNoteSend");
  BOOL none = field && !send.enabled;
  [sent removeAllObjects];
  field.stringValue = @"Use the other account, please";
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:field];
  BOOL some = send.enabled;
  [send performClick:nil];
  MVPumpUntil(1, ^BOOL {
    return !strip.field;
  });
  MVCheck([@"agent: its words are asked for in a field, and sent once there are any" stringByAppendingString:in], none && some && !strip.field && [sent isEqual:@[@{@"op": @"control", @"name": @"tellAgent", @"text": @"Use the other account, please"}]], [NSString stringWithFormat:@"%d %d %@", none, some, sent]);
  [stage handle:@"notes" message:note(@"Use the other account, please", NO)];
  MVPump(0.05);
  MVCheck([@"agent: words that wait stand at the device's foot with no agent there, and can be deleted" stringByAppendingString:in], !strip.hidden && [strip.line isEqual:[@"“Use the other account, please” · " stringByAppendingString:MVWithin(MVWord(@"Not read yet"))]] && seen(strip, @"agentNoteDrop"), strip.line);
  NSString *all = MVFindControl(strip, @"agentWords").toolTip, *kept = strip.line;
  [stage handle:@"notes" message:note(@"Use the other account, whose name and code are on the desk, then open the basket and wait", NO)];
  MVPump(0.05);
  NSString *end = [@"…” · " stringByAppendingString:MVWithin(MVWord(@"Not read yet"))];
  MVCheck([@"agent: a note longer than the strip loses its end and never that it was not read, and all of it stands under the pointer with when it is" stringByAppendingString:in], [strip.line hasPrefix:@"“Use the other account"] && [strip.line hasSuffix:end] && [MVFindControl(strip, @"agentWords").toolTip hasPrefix:@"“Use the other account, whose name and code are on the desk, then open the basket and wait”"] && [all isEqual:[kept stringByAppendingFormat:@"\n%@", MVWord(@"The agent reads it with its next call on this device.")]], [NSString stringWithFormat:@"%@ | %@", strip.line, all]);
  [sent removeAllObjects];
  [MVFindControl(strip, @"agentNoteDrop") performClick:nil];
  MVCheck([@"agent: deleting them asks the parent by their id" stringByAppendingString:in], [sent isEqual:@[@{@"op": @"control", @"name": @"untellAgent", @"note": @"n1"}]], sent.description);
  [stage handle:@"agent"
        message:@{@"driving": @YES,
                  @"tool": @"tap",
                  @"client": @"Acme Agent"}];
  [stage handle:@"notes" message:note(@"Use the other account, please", YES)];
  MVPump(0.05);
  MVCheck([@"agent: read, they say so, to a screen reader too, and are no longer to delete" stringByAppendingString:in], [strip.line isEqual:[@"“Use the other account, please” · " stringByAppendingString:MVWithin(MVWord(@"Read"))]] && !seen(strip, @"agentNoteDrop") && [MVLastAnnounced() isEqual:MVFormat(@"Read by %@", @[@"Acme Agent"])], [NSString stringWithFormat:@"%@ | %@", strip.line, MVLastAnnounced()]);
  [stage handle:@"notes" message:@{@"notes": @[]}];
  MVCheck([@"agent: then it says what the agent does again" stringByAppendingString:in], [strip.line isEqual:MVWord(@"Working on this device")], strip.line);
}

/// Whole at the least a window is wide, and over it the bar of a design compared.
static void checkRoom(MVStage *stage, MVWindow *window, NSString *in) {
  MVAgentStrip *strip = window.agentStrip;
  [window openInspector:NO];
  [window.nsWindow setContentSize:NSMakeSize(380, 700)];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSNumber *taken in @[@NO, @YES]) {
    [stage handle:@"taken" message:@{@"on": taken}];
    MVPump(0.05);
    [strip layoutSubtreeIfNeeded];
    MVWordsCut(strip, strip, cut);
    // where its words would take the room of who is there, the note's button is its mark
    if (seen(strip, @"agentTell") || ![MVFindControl(strip, @"agentTellMark").accessibilityLabel isEqual:MVWord(@"Leave Note…")]) [cut addObject:@"Leave Note…"];
    for (NSString *name in @[@"agentTellMark", taken.boolValue ? @"agentBack" : @"agentTake", @"agentWords"])
      if (!seen(strip, name)) [cut addObject:name];
    if ([(id<MVFitsWords>)MVFindControl(strip, @"agentWords") cut]) [cut addObject:strip.title];
  }
  MVCheck([@"agent: at the least a window is wide its words are whole and its buttons stand" stringByAppendingString:in], !cut.count && NSWidth(strip.frame) <= 360, [NSString stringWithFormat:@"%@ in %@", [cut componentsJoinedByString:@", "], NSStringFromRect(strip.frame)]);
  [window.nsWindow setContentSize:NSMakeSize(700, 800)];
  [window showDesign:@{@"rows": @[]}];
  MVPump(0.05);
  NSRect bar = window.designShow.bar.frame, device = inStage(window, @"_frame");
  MVCheck([@"agent: a design's bar stands over it, and the device over both" stringByAppendingString:in], NSMinY(bar) >= NSMaxY(strip.frame) && NSMinY(device) >= NSMaxY(bar), [NSString stringWithFormat:@"%@ %@ %@", NSStringFromRect(strip.frame), NSStringFromRect(bar), NSStringFromRect(device)]);
  [window showDesign:nil];
}

void MVCheckAgent(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSString *in = turkish.boolValue ? @", in Turkish" : @"";
    MVStage *stage = [[MVStage alloc] initNamed:@"agent" room:nil windowless:NO];
    stage.behind = YES;
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"agent",
                        @"look": @{@"controls": @[@"home"]}}];
    [stage setValue:window forKey:@"_window"];
    NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
    MVTapEmits(^(NSDictionary *message) {
      if ([message[@"op"] isEqual:@"control"]) [sent addObject:message];
    });
    [window setStatus:@{@"state": @"live"}];
    [window setPicture:CGSizeMake(1320, 2868)];
    [window.nsWindow setContentSize:NSMakeSize(1000, 800)];
    MVPump(0.1);
    checkComes(stage, window, in);
    checkBody(stage, window, in);
    checkTaken(stage, window, sent, in);
    checkNote(stage, window, sent, in);
    checkRoom(stage, window, in);
    MVTapEmits(nil);
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
}
