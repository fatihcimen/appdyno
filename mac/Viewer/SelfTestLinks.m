// The Links pane, in the Send panel of a window kept behind: how a person reaches it, what Return sends, and what an answer shows.
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestPanesFed.h"
#import "SelfTestSend.h"
#import "SendPanel.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

void MVPressReturn(NSWindow *window) {
  [window sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:kVK_Return]];
  MVPump(0.1);
}

static BOOL typesInto(NSWindow *window, NSTextField *field) {
  id editing = window.firstResponder;
  return [editing isKindOfClass:NSTextView.class] && [(NSTextView *)editing delegate] == (id)field;
}

/// The keyboard as a person's command left it: the panel's, its field typing at once, by the one place that gives it. A
/// click on the device gives it back, and nothing but a command asks for it again: not the pane shown again, an answer,
/// nor its title. Nothing a test keeps behind is key: given the keyboard, the panel stands as key in its place, and gives
/// it up as AppKit takes it from the panel for a click on another window.
static void checkKeyboard(MVWindow *window, MVSendPanel *send, NSTextField *field) {
  NSWindow *panel = send.panel, *device = window.nsWindow;
  BOOL asked = panel.isKeyWindow && typesInto(panel, field);
  NSPoint at = [window.screenView convertPoint:NSMakePoint(NSMidX(window.screenView.bounds), NSMidY(window.screenView.bounds)) toView:nil];
  for (NSNumber *type in @[@(NSEventTypeLeftMouseDown), @(NSEventTypeLeftMouseUp)])
    [device sendEvent:[NSEvent mouseEventWithType:(NSEventType)type.unsignedIntegerValue location:at modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:device.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
  [panel resignKeyWindow];
  [window showPane:MVPaneLinks];
  [window.inspector.links show:@{@"op": @"answer",
                                 @"name": @"openLink",
                                 @"recent": @[],
                                 @"app": @"dev.app"}];
  [send retitle];
  MVPump(0.1);
  NSEvent *key = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagCommand timestamp:0 windowNumber:device.windowNumber context:nil characters:@"h" charactersIgnoringModifiers:@"h" isARepeat:NO keyCode:kVK_ANSI_H];
  MVCheck(@"links: Open Link gives the panel the keyboard and its field types at once, and a click on the device takes it back for good", asked && !panel.isKeyWindow && device.canBecomeKeyWindow && send.shown && MVShortcutMayAct(key, (MVOffscreenWindow *)device), [NSString stringWithFormat:@"asked %d, key after %d", asked, panel.isKeyWindow]);
  [panel makeFirstResponder:field];
}

/// Command and an arrow while a person types a link: the field's, where the menu's Rotate and Volume took them first. The
/// items wait for that key alone: chosen by the pointer they act, and show their keys.
static void checkCaretKeys(MVWindow *window, NSTextField *field) {
  NSMenu *device = MVControlMenu(@"Device", nil);
  id<NSUserInterfaceValidations> validates = (id<NSUserInterfaceValidations>)window;
  NSWindow *panel = field.window;
  NSEvent * (^press)(NSWindow *, NSString *) = ^(NSWindow *in, NSString *key) {
    return [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagCommand | NSEventModifierFlagFunction timestamp:0 windowNumber:in.windowNumber context:nil characters:key charactersIgnoringModifiers:key isARepeat:NO keyCode:0];
  };
  BOOL waits = YES, shown = YES;
  for (NSString *name in @[@"rotateLeft", @"rotateRight", @"volumeUp", @"volumeDown"]) {
    NSMenuItem *item = [device itemAtIndex:[device indexOfItemWithRepresentedObject:name]];
    waits = waits && MVArrowKeyHeld(item, press(panel, item.keyEquivalent));
    shown = shown && item.keyEquivalent.length == 1 && item.keyEquivalentModifierMask == NSEventModifierFlagCommand && !MVArrowKeyHeld(item, nil) && [validates validateUserInterfaceItem:item];
  }
  NSMenuItem *home = [device itemAtIndex:[device indexOfItemWithRepresentedObject:@"home"]];
  NSTextView *editor = (NSTextView *)panel.firstResponder;
  [editor insertText:@"https://example.test/a" replacementRange:NSMakeRange(NSNotFound, 0)];
  NSString *left = [NSString stringWithFormat:@"%C", (unichar)NSLeftArrowFunctionKey];
  [panel sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagCommand | NSEventModifierFlagFunction timestamp:0 windowNumber:panel.windowNumber context:nil characters:left charactersIgnoringModifiers:left isARepeat:NO keyCode:kVK_LeftArrow]];
  MVCheck(@"keys: typing a link, Command and an arrow move its caret, and turn and sound nothing of the device", waits && !MVArrowKeyHeld(home, press(panel, @"h")) && editor.selectedRange.location == 0, [NSString stringWithFormat:@"caret at %lu", (unsigned long)editor.selectedRange.location]);
  MVCheck(@"keys: Rotate and Volume show their keys, and act chosen by the pointer", shown, nil);
  // as a click on the device gives it the keyboard, and the field none
  [panel makeFirstResponder:nil];
  [window.nsWindow makeFirstResponder:window.screenView];
  NSMenuItem *turn = [device itemAtIndex:[device indexOfItemWithRepresentedObject:@"rotateLeft"]];
  MVCheck(@"keys: and they are the device's again once it has the keyboard", !MVArrowKeyHeld(turn, press(window.nsWindow, turn.keyEquivalent)), nil);
  [panel makeFirstResponder:field];
  field.stringValue = @"";
}

static void checkAnswers(MVLinkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVAnswerView *answer = pane.answer;
  [pane show:@{@"op": @"answer", @"name": @"openLink", @"line": @"Connecting to a device"}];
  MVCheck(@"links: progress shows as it comes", [pane.answer.said containsString:@"Connecting"], pane.answer.said);
  MVHoldStill(YES);
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"ok": @YES,
               @"text": @"Opened app://screen/form",
               @"recent": @[@"app://screen/form", @"https://example.test/item/7"]}];
  MVCheck(@"links: what the op did is said, with no move for a person who asked for less", [pane.answer.said isEqual:@"Opened app://screen/form"] && ![answer.layer animationForKey:@"slide"], pane.answer.said);
  MVHoldStill(NO);
  MVCheck(@"links: the recent links stand under a heading", pane.rows.count == 3 && pane.rows[0].header && [pane.rows[2].key isEqual:@"https://example.test/item/7"], [[pane.rows valueForKey:@"title"] componentsJoinedByString:@"|"]);
  NSString *refusal = @"this link is not on this server's allow list", *hint = @"The hub was started with a list of allowed links that leaves this one out.";
  [pane fill:@"https://elsewhere.test/" app:nil];
  MVPressReturn(pane.window);
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"ok": @NO,
               @"text": refusal,
               @"hint": hint}];
  MVCheck(@"links: a refusal is shown whole, with what to do", [pane.answer.said isEqual:MVWord(refusal)] && [pane.answer.hint isEqual:MVWord(hint)], [NSString stringWithFormat:@"%@ / %@", pane.answer.said, pane.answer.hint]);
  MVCheck(@"links: an answer arrives with a move, where motion is on", [answer.layer animationForKey:@"slide"] != nil, nil);
  [pane.window layoutIfNeeded];
  NSView *mark = [answer valueForKey:@"_mark"];
  NSRect at = [mark convertRect:mark.bounds toView:pane];
  MVCheck(@"links: an answer reads from the pane's edge, its mark beside its words", NSMinX(at) < 2 && NSWidth(at) < 20, NSStringFromRect(at));
  [sent removeAllObjects];
  // the one real click the recent links take here; where macOS posts none, the link is chosen for what follows
  MVList *recent = [pane valueForKey:@"_recent"];
  if (!MVPokeListRow(recent, @"https://example.test/item/7")) MVChooseRowForSetUp(recent, @"https://example.test/item/7");
  MVPump(0.2);
  MVCheckRowClick(@"links: a real click on a recent link chooses it", [recent.selected.title isEqual:@"https://example.test/item/7"], recent.selected.title);
  MVPressReturn(pane.window);
  MVCheck(@"links: a recent link chosen opens again with Return", [sent.lastObject[@"url"] isEqual:@"https://example.test/item/7"], [sent.lastObject description]);
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"suggested": @[@{@"url": @"app://", @"kind": @"scheme"}, @{@"url": @"https://example.test/order*", @"kind": @"filter"}, @{@"url": @"https://example.test", @"kind": @"domain", @"state": @"verified"}]}];
  NSArray<NSString *> *titles = [pane.rows valueForKey:@"title"];
  MVCheck(@"links: the links the app opens stand under their own heading, after the recent ones", titles.count == 7 && [titles[3] isEqual:MVWord(@"This app's links")] && [pane.rows.lastObject.detail isEqual:MVWord(@"Verified: opens in the app")], [titles componentsJoinedByString:@"|"]);
  // a Samsung's read `filter` under each link of the app's manifest, the op's word for its kind
  NSArray<NSString *> *kinds = @[pane.rows[4].detail ?: @"", pane.rows[5].detail ?: @""];
  MVCheck(@"links: each kind of link says what it is in a person's words", [kinds isEqual:@[MVWord(@"The app's own scheme"), MVWord(@"Named in the app's manifest")]], [kinds componentsJoinedByString:@"|"]);
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"suggested": @[@{@"url": @"https://example.test", @"kind": @"domain", @"state": @"legacy_failure"}]}];
  MVCheck(@"links: an App Link that failed verification says so plainly", [pane.rows.lastObject.detail isEqual:MVWord(@"Failed verification: opens in the browser")], pane.rows.lastObject.detail);
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"suggested": @[],
               @"linksWhy": @"an iPhone's installed app is not read from here: list the links of its build on a simulator"}];
  MVCheck(@"links: a device that cannot tell an app's links says why, whole, over where they would stand", [pane.why hasPrefix:@"An iPhone's installed app"] && ![[pane.rows valueForKey:@"title"] containsObject:MVWord(@"This app's links")], pane.why);
  // a list's row with no line beneath, as that note stood, ended the window as it was drawn
  NSTableView *table = [[pane valueForKey:@"_recent"] documentView];
  MVRow *bare = [MVRow new];
  bare.title = @"A row with no line beneath";
  [(MVList *)[pane valueForKey:@"_recent"] setRows:@[bare]];
  [(NSView *)[pane valueForKey:@"_recent"] setHidden:NO];
  [pane.window displayIfNeeded];
  MVCheck(@"links: and a row with no line beneath is drawn", [table viewAtColumn:0 row:0 makeIfNecessary:NO] != nil, nil);
  MVRow *lines = [MVRow new];
  lines.title = @"No measure";
  lines.detail = @"step 2 failed: tap id=open_form\nno element matches";
  [(MVList *)[pane valueForKey:@"_recent"] setRows:@[lines]];
  [pane.window displayIfNeeded];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  NSMutableArray<NSView *> *under = [NSMutableArray arrayWithObject:[table viewAtColumn:0 row:0 makeIfNecessary:NO] ?: [NSView new]];
  while (under.count) {
    NSView *view = under.lastObject;
    [under removeLastObject];
    if ([view isKindOfClass:NSTextField.class]) [said addObject:((NSTextField *)view).stringValue];
    [under addObjectsFromArray:view.subviews];
  }
  MVCheck(@"list: a row's line beneath stands on one line, where a second stood over the next row", [said containsObject:@"No measure"] && ![[said componentsJoinedByString:@""] containsString:@"\n"], [said componentsJoinedByString:@"|"]);
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"suggested": @[@{@"url": @"app://", @"kind": @"scheme"}, @{@"url": @"https://example.test/order*", @"kind": @"filter"}, @{@"url": @"https://example.test", @"kind": @"domain", @"state": @"verified"}]}];
  MVChooseRowForSetUp([pane valueForKey:@"_recent"], @"https://example.test/order*");
  MVPump(0.2);
  NSTextField *field = [pane valueForKey:@"_field"];
  MVCheck(@"links: one chosen stands in the field, a filter's star left for a person to fill", [field.stringValue isEqual:@"https://example.test/order"], field.stringValue);
}

/// The app field's chevron: the app in front, the person's own, then the rest the device lists, each once; one picked
/// stands in the field, and the links it opens are asked.
static void checkAppMenu(MVLinkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"app": @"dev.app",
               @"apps": @[@{@"id": @"dev.app", @"name": @"Fixture"}, @{@"id": @"dev.shop", @"name": @"Shop"}, @{@"id": @"dev.app.xctrunner", @"name": @"Runner"}]}];
  [pane showApps:@{@"apps": @[@{@"id": @"com.apple.Preferences", @"name": @"Settings"}, @{@"id": @"dev.shop", @"name": @"Shop"}]}];
  NSString *front = ((NSTextField *)[pane valueForKey:@"_app"]).stringValue;
  MVCheck(@"links: the app in front stands in the field by its name, as the device names it", [front isEqual:@"Fixture"], front);
  NSMenu *menu = [pane valueForKey:@"appMenu"];
  NSMutableArray *offered = [NSMutableArray array];
  for (NSMenuItem *item in menu.itemArray) [offered addObject:item.separatorItem ? @"-" : item.representedObject ?
                                                                                                                 : item.title];
  NSArray *expected = @[MVWord(@"In Front"), @"dev.app", @"-", MVWord(@"Your Apps"), @"dev.shop", @"-", MVWord(@"Other Apps"), @"com.apple.Preferences"];
  MVCheck(@"links: the app field's menu offers the app in front, the person's own, then the rest, each once and no test runner", [offered isEqual:expected], [offered componentsJoinedByString:@"|"]);
  [sent removeAllObjects];
  NSInteger shop = [menu indexOfItemWithRepresentedObject:@"dev.shop"];
  if (shop >= 0) [menu performActionForItemAtIndex:shop];
  NSTextField *app = [pane valueForKey:@"_app"];
  MVCheck(@"links: an app picked from it stands in the field by its name, and the links its id opens are asked", [app.stringValue isEqual:@"Shop"] && sent.count == 1 && [sent[0][@"name"] isEqual:@"links"] && [sent[0][@"app"] isEqual:@"dev.shop"], [NSString stringWithFormat:@"%@ | %@", app.stringValue, sent]);
  // a build and its debug build of one name: a link picked for the second opened in the first
  [pane showApps:@{@"apps": @[@{@"id": @"dev.shop", @"name": @"Shop"}, @{@"id": @"dev.shop.debug", @"name": @"Shop"}]}];
  menu = [pane valueForKey:@"appMenu"];
  [sent removeAllObjects];
  NSInteger debug = [menu indexOfItemWithRepresentedObject:@"dev.shop.debug"];
  if (debug >= 0) [menu performActionForItemAtIndex:debug];
  MVCheck(@"links: of two apps of one name the one picked is asked of, by its id", [app.stringValue isEqual:@"dev.shop.debug"] && [sent.lastObject[@"app"] isEqual:@"dev.shop.debug"], [NSString stringWithFormat:@"%@ | %@", app.stringValue, sent]);
}

void MVCheckLinks(void) {
  MVCheckLinksFed();
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"links",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  MVLinkPane *pane = window.inspector.links;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [window pokeMenu:@"openLink"];
  MVPump(0.3);
  NSTextField *field = [pane valueForKey:@"_field"];
  MVSendPanel *send = window.inspector.send;
  NSView *both = ((NSView *)[send valueForKey:@"_segments"]);
  MVCheck(@"send: Link and Push stand as tall as the Inspector's own pairs", both.fittingSize.height == 24, @(both.fittingSize.height).stringValue);
  NSWindow *panel = pane.window;
  MVCheck(@"links: Open Link in More shows the Send panel on Link, its field taking the keyboard, and leaves the Inspector as it was", send.shown && panel == send.panel && send.chosen == MVPaneLinks && !window.inspecting && typesInto(panel, field), NSStringFromClass([panel.firstResponder class]));
  MVCheck(@"links: the panel names its device, floats over the app's windows, and a click on its buttons takes no keyboard", [panel.title isEqual:MVFormat(@"Send to %@", @[@"links"])] && send.panel.floatingPanel && send.panel.becomesKeyOnlyIfNeeded, panel.title);
  MVCheck(@"links: the pane asks for this device's recent links and the app in front as it shows", sent.count == 1 && [sent[0][@"name"] isEqual:@"links"], sent.description);
  checkKeyboard(window, send, field);
  checkCaretKeys(window, field);
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"recent": @[],
               @"app": @"dev.app"}];
  MVCheck(@"links: its field and button say what they are to a screen reader", [field.accessibilityLabel isEqual:MVWord(@"Link to open")] && [MVFindControl(panel.contentView, @"openLinkGo").accessibilityLabel isEqual:MVControlTitle(@"openLink")], nil);
  [sent removeAllObjects];
  [pane fill:@"  appdyno-fixture://open/form " app:nil];
  MVPressReturn(panel);
  MVPressReturn(panel);
  MVCheck(@"links: Return sends the link, once, until its answer comes, in the app in front", sent.count == 1 && [sent[0][@"name"] isEqual:@"openLink"] && [sent[0][@"url"] isEqual:@"appdyno-fixture://open/form"] && [sent[0][@"app"] isEqual:@"dev.app"], sent.description);
  MVCheck(@"links: and says it is opening", [pane.answer.said containsString:@"appdyno-fixture://open/form"], pane.answer.said);
  checkAnswers(pane, sent);
  checkAppMenu(pane, sent);
  MVCheckSend();
}
