// The Push pane in a window kept behind: what the op says a device takes, the fields that follow the type, the payload
// to start from, what a send carries, an answer shown whole, and a token a person types where a route takes one. An
// app's id is typed as a person types it, key by key with no end to the editing, and chosen from the device's apps.
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestPanesFed.h"
#import "SendPanel.h"
#import "WindowParts.h"
#import "Words.h"

static NSString *const kToken = @"c0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffee";

/// The person's own apps, as the parent lists them with what a device takes.
static NSArray *ownApps(void) {
  return @[@{@"id": @"dev.other", @"name": @"Other"}, @{@"id": @"dev.app", @"name": @"Shop"}];
}

/// What a simulator takes for the app in front, none named: the parent says which it asked for.
static NSDictionary *typesSaid(void) {
  return @{@"op": @"answer",
           @"name": @"push",
           @"app": @"dev.app",
           @"asked": @"",
           @"apps": ownApps(),
           @"types": @[
             @{@"type": @"alert",
               @"route": @"simctl push",
               @"fields": @[@"title", @"body", @"data"],
               @"template": @"{\"aps\":{\"alert\":{\"title\":\"T\"}}}"},
             @{@"type": @"background", @"why": @"simctl takes no push with nothing to see"},
             @{@"type": @"rich",
               @"route": @"simctl push with mutable-content",
               @"fields": @[@"title", @"body", @"image", @"data"],
               @"template": @"{\"aps\":{\"mutable-content\":1},\"image\":\"I\"}"},
           ]};
}

/// The same, for the app named.
static NSDictionary *typesFor(NSString *app) {
  NSMutableDictionary *said = [typesSaid() mutableCopy];
  said[@"asked"] = app;
  return said;
}

/// Why an emulator's app with no Firebase Messaging takes only a tapped push, as the parent says it.
static NSString *const kNoFcm = @"This app has no Firebase Messaging, and an Android push reaches an app only through it.";

/// What such an app takes: the tapped push alone.
static NSDictionary *noFcmSaid(NSString *app) {
  return @{@"op": @"answer",
           @"name": @"push",
           @"app": @"dev.app",
           @"asked": app,
           @"apps": ownApps(),
           @"platform": @"android",
           @"types": @[
             @{@"type": @"alert", @"why": kNoFcm},
             @{@"type": @"background", @"why": kNoFcm},
             @{@"type": @"live_activity", @"why": kNoFcm},
             @{@"type": @"tapped",
               @"route": @"am start",
               @"fields": @[@"data"],
               @"template": @"{}"},
           ]};
}

/// The same once APNs is set up: a route by it names the tokens it goes by.
static NSDictionary *tokensSaid(void) {
  return @{@"op": @"answer",
           @"name": @"push",
           @"asked": @"dev.app",
           @"types": @[
             @{@"type": @"alert",
               @"route": @"simctl push",
               @"fields": @[@"title"],
               @"template": @"{}"},
             @{@"type": @"rich",
               @"route": @"APNs' sandbox",
               @"fields": @[@"title"],
               @"template": @"{}",
               @"tokens": @[@"device"]},
             @{@"type": @"live_activity",
               @"route": @"APNs' sandbox",
               @"fields": @[],
               @"template": @"{}",
               @"tokens": @[@"activity", @"start"]},
           ]};
}

/// A note shows each of its lines: none cut at its end, at the width the form gave it.
/// An app as the menu says it, its name and its id.
static NSString *under(NSMenuItem *app) {
  if (@available(macOS 14.4, *))
    if (app.subtitle) return [NSString stringWithFormat:@"%@  %@", app.title, app.subtitle];
  return app.attributedTitle.string;
}

static BOOL whole(NSTextField *note) {
  NSRect needed = [note.attributedStringValue boundingRectWithSize:NSMakeSize(NSWidth(note.frame) - 4, CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin];
  return !note.isHiddenOrHasHiddenAncestor && NSHeight(note.frame) >= NSHeight(needed) - 1;
}

/// Each control the form shows stands inside the pane, and every name ends where the others do.
static NSString *outOfLine(MVPushPane *pane) {
  NSDictionary *state = pane.state;
  double wide = [state[@"wide"] doubleValue], nameEnd = -1;
  for (NSArray *at in state[@"frames"]) {
    double x = [at[2] doubleValue], w = [at[4] doubleValue];
    if (x < -2 || x + w > wide + 2 || w < 1) return [at description];
    if ([at[1] intValue] == 0 && [at[0] intValue] != 10) {
      if (nameEnd >= 0 && fabs(x + w - nameEnd) > 1) return [at description];
      nameEnd = x + w;
    }
  }
  return nil;
}

static void checkToken(MVPushPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVHoldStill(YES);
  [pane show:@{@"op": @"answer",
               @"name": @"push",
               @"ok": @YES,
               @"text": @"Pushed to dev.app"}];
  NSView *card = [pane valueForKey:@"_tokenCard"];
  NSGridRow *row = [(NSGridView *)[pane valueForKey:@"_form"] cellForView:card].row;
  MVCheck(@"push: no token field where no route takes one a person types", row.hidden, nil);
  [pane show:tokensSaid()];
  NSPopUpButton *type = [pane valueForKey:@"_type"], *kind = [pane valueForKey:@"_kind"];
  NSTextField *token = [pane valueForKey:@"_token"], *note = [pane valueForKey:@"_tokenNote"];
  MVCheck(@"push: a field unseen as it is typed where a route takes a token, with each kind the routes go by", !row.hidden && [token isKindOfClass:NSSecureTextField.class] && kind.numberOfItems == 3 && [[kind itemAtIndex:2].title isEqual:MVWord(@"Push to Start")], [kind.itemTitles componentsJoinedByString:@"|"]);
  [type selectItemAtIndex:2];
  [type sendAction:type.action to:type.target];
  MVCheck(@"push: the kind follows the type, and the pane says whose the token is and for how long", [kind.titleOfSelectedItem isEqual:MVWord(@"Activity")] && [note.stringValue isEqual:MVWord(@"Kept for this session only, as dev.app's Activity token")], note.stringValue);
  MVCheck(@"push: the token's field, kind and button say what they are to a screen reader", [token.accessibilityLabel isEqual:MVWord(@"Push token")] && [kind.accessibilityLabel isEqual:MVWord(@"Kind of token")] && [MVFindControl(pane.window.contentView, @"pushTokenGo").accessibilityLabel isEqual:MVWord(@"Keep push token")], nil);
  [kind selectItemAtIndex:2];
  [kind sendAction:kind.action to:kind.target];
  [sent removeAllObjects];
  token.stringValue = kToken;
  [pane.window makeFirstResponder:token];
  MVPressReturn(pane.window);
  MVPressReturn(pane.window);
  NSDictionary *wanted = @{@"op": @"control", @"name": @"pushToken", @"app": @"dev.app", @"token": kToken, @"kind": @"start"};
  MVCheck(@"push: Return keeps the token for the app and kind in the pane, once, and the field lets it go", sent.count == 1 && [sent[0] isEqual:wanted] && !token.stringValue.length, sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"push",
               @"ok": @YES,
               @"text": @"Kept dev.app's start token for this session only"}];
  MVCheck(@"push: what became of the token is said, with no move for a person who asked for less, and none of the token", [pane.answer.said containsString:@"session only"] && ![pane.answer.layer animationForKey:@"slide"] && ![note.stringValue containsString:kToken], pane.answer.said);
  [pane show:@{@"op": @"answer",
               @"name": @"push",
               @"ok": @YES,
               @"caution": @YES,
               @"text": @"Sent, but no notification shows: the app has not allowed notifications"}];
  MVCheck(@"push: one sent that shows nothing is a caution, not a success", pane.answer.caution, pane.answer.said);
  MVHoldStill(NO);
  // a secure field with the keyboard keeps the Mac's other apps from what is typed: it lets go
  [pane.window makeFirstResponder:nil];
  [pane show:typesSaid()];
  MVCheck(@"push: the field goes with the routes that took a token", row.hidden, nil);
  MVPushPane *asks = [MVPushPane new];
  NSGridRow *types = [(NSGridView *)[asks valueForKey:@"_form"] cellForView:[asks valueForKey:@"_type"]].row;
  BOOL before = types.hidden;
  [asks show:typesSaid()];
  MVCheck(@"push: while the device is asked what it takes there is no menu of types, which was empty, and then there is", before && !types.hidden, nil);
}

/// In the hub a device's Inspector stands in the room's slot, apart from the device's views: what it and its panes send
/// still names that device, as the hub sends to a device only by its stage.
static void checkInHub(void) {
  MVHub *hub = MVOpenHub(NO);
  MVWindow *window = [[MVWindow alloc] initInRoom:hub.room];
  [window configure:@{@"title": @"push",
                      @"stage": @"emulator-5554",
                      @"look": @{@"controls": @[@"home"]}}];
  [window pokeMenu:@"push"];
  MVPump(0.3);
  MVInspector *inspector = window.inspector;
  BOOL apart = YES;
  for (NSView *above = inspector.push; above; above = above.superview)
    if ([above isKindOfClass:MVRootView.class]) apart = NO;
  MVCheck(@"push: in the hub its pane stands apart from the device's views", apart, nil);
  MVCheck(@"push: and what Push, Links and Apps send names the device", [MVStageOf(inspector.push) isEqual:@"emulator-5554"] && [MVStageOf(inspector.links) isEqual:@"emulator-5554"] && [MVStageOf(inspector) isEqual:@"emulator-5554"], MVStageOf(inspector.push));
  // the Network pane stands in a window of its own, and names the device from the first, as its summary watches through it
  MVNetworkPane *network = inspector.network;
  NSString *before = MVStageOf(network);
  [network openWindow:YES];
  NSString *named = inspector.networkWindow.identifier;
  [network openWindow:NO];
  MVCheck(@"network: what its pane sends names the device, its window shut or open, and the window is named by it", [before isEqual:@"emulator-5554"] && [MVStageOf(network) isEqual:@"emulator-5554"] && [named isEqual:@"appdynoNetwork:emulator-5554"], [NSString stringWithFormat:@"%@ %@", before, named]);
  [window leave];
}

/// In Turkish, whose names and reasons run longer, the form as a Turkish Mac builds it: each name in its column, every
/// control inside the pane, and why a type cannot go whole.
static void checkInTurkish(void) {
  MVTestTurkish(YES);
  MVWindow *window = MVPushWindow(nil);
  MVPushPane *pane = window.inspector.push;
  NSString *refused = @"This app has no Firebase Messaging, and an Android push reaches an app only through it.";
  [pane fill:@{@"app": @"dev.app"}];
  [pane show:@{@"op": @"answer",
               @"name": @"push",
               @"asked": @"dev.app",
               @"types": @[
                 @{@"type": @"alert", @"why": refused},
                 @{@"type": @"live_activity", @"why": refused},
                 @{@"type": @"tapped",
                   @"route": @"am start",
                   @"fields": @[@"data"],
                   @"template": @"{}"},
               ]}];
  [pane.window layoutIfNeeded];
  NSTextField *cannot = [pane valueForKey:@"_cannot"];
  NSString *said = [NSString stringWithFormat:@"%@, %@: %@", MVWord(@"Alert"), MVWord(@"Live Activity"), MVSentence(refused)];
  NSString *out = outOfLine(pane);
  MVCheck(@"push: in Turkish every control stands inside the pane, the names end in one line, and why is whole", !out && [cannot.stringValue isEqual:said] && ![said isEqual:[@"Alert, Live Activity: " stringByAppendingString:refused]] && whole(cannot), out ?: cannot.stringValue);
  [window leave];
  MVTestTurkish(NO);
}

MVWindow *MVPushWindow(NSMutableArray<NSDictionary *> *sent) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"push",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  if (sent) window.inspector.push.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [window pokeMenu:@"push"];
  MVPump(0.3);
  return window;
}

void MVCheckPush(void) {
  MVCheckPushFed();
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVWindow *window = MVPushWindow(sent);
  MVPushPane *pane = window.inspector.push;
  BOOL listed = NO;
  for (NSDictionary *m in sent) listed |= [m[@"op"] isEqual:@"app"] && [m[@"action"] isEqual:@"list"];
  MVCheck(@"push: Send Push in More shows the Send panel on Push, and asks what this device takes and which apps it has", window.inspector.send.shown && window.inspector.send.chosen == MVPanePush && pane.window == window.inspector.send.panel && [sent.lastObject[@"name"] isEqual:@"pushes"] && listed, sent.description);
  MVCheck(@"push: in a window of its own, of one device, what it sends names none", MVStageOf(pane) == nil, MVStageOf(pane));
  NSButton *go = (NSButton *)MVFindControl(pane.window.contentView, @"pushGo");
  MVCheck(@"push: nothing can be sent before the device says what it takes", !go.enabled, nil);
  [pane show:typesSaid()];
  [pane.window layoutIfNeeded];
  NSPopUpButton *type = [pane valueForKey:@"_type"];
  NSTextField *app = [pane valueForKey:@"_app"], *cannot = [pane valueForKey:@"_cannot"];
  MVCheck(@"push: the app in front stands in its field by its name, as the device names it, and Send is ready", [app.stringValue isEqual:@"Shop"] && [[pane valueForKey:@"appNamed"] isEqual:@"dev.app"] && go.enabled, app.stringValue);
  NSTextField *how = [pane valueForKey:@"_how"];
  MVCheck(@"push: a type says what it does in words of its own, and how it goes on this device under the pointer", [how.stringValue isEqual:MVWord(@"A notification a person sees, with a title and a body")] && [how.toolTip isEqual:@"simctl push"], how.stringValue);
  MVCheck(@"push: a type the device does not take is there, and cannot be chosen, with why in sight and under the pointer", type.numberOfItems == 3 && ![type itemAtIndex:1].enabled && [[type itemAtIndex:1].toolTip containsString:@"simctl"] && [type.titleOfSelectedItem isEqual:MVWord(@"Alert")] && [cannot.stringValue isEqual:[MVWord(@"Background") stringByAppendingString:@": simctl takes no push with nothing to see"]] && whole(cannot), cannot.stringValue);
  MVCheck(@"push: every control stands inside the pane, and the names end in one line", !outOfLine(pane), outOfLine(pane));
  // the owner's case: an app's id typed, its fields filled, and Send for the types of the app that stood there before
  [pane.window makeFirstResponder:app];
  [app.currentEditor selectAll:nil];
  [app.currentEditor deleteBackward:nil];
  MVPump(0.6);
  [pane show:typesSaid()];
  MVCheck(@"push: a field a person emptied stays empty as they pause: the app in front is not typed back into it", !app.stringValue.length && !go.enabled, app.stringValue);
  [sent removeAllObjects];
  for (NSString *key in @[@"d", @"e", @"v", @".", @"o", @"t", @"h", @"e", @"r"]) [app.currentEditor insertText:key];
  MVCheck(@"push: as an app's id is typed, Send waits: the types shown are another app's", !go.enabled && sent.count == 0, sent.description);
  MVPump(0.6);
  MVCheck(@"push: a moment after the typing stops, and still in the field, the pane asks what that app takes", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"pushes", @"app": @"dev.other"})] && pane.window.firstResponder == app.currentEditor, sent.description);
  [pane show:typesSaid()];
  MVCheck(@"push: a late answer for the app before shows nothing, and asks nothing again", !go.enabled && sent.count == 1, sent.description);
  [pane show:noFcmSaid(@"dev.other")];
  [pane.window layoutIfNeeded];
  // Android names its own kinds alone: the push a Live Activity takes on an iPhone is a Live Update there
  NSString *refused = [NSString stringWithFormat:@"%@, %@, %@: %@", MVWord(@"Alert"), MVWord(@"Background"), MVWord(@"Live Update"), MVWord(kNoFcm)];
  MVCheck(@"push: that app's types come in its place: the one it takes is chosen, and why the rest cannot go is in sight, by Android's own names", [type.titleOfSelectedItem isEqual:MVWord(@"Tapped")] && [cannot.stringValue isEqual:refused] && whole(cannot) && [pane.state[@"fields"] isEqual:@[@"data"]] && go.enabled, cannot.stringValue);
  [sent removeAllObjects];
  [go performClick:nil];
  MVCheck(@"push: Send sends that app the type it takes", [sent.lastObject[@"args"] isEqual:(@{@"app": @"dev.other", @"type": @"tapped"})], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"push",
               @"ok": @YES,
               @"text": @"Opened dev.other as a tapped push"}];
  // a click on Send while the types are another app's asks for the app's own, and sends nothing
  [app.currentEditor selectAll:nil];
  [app.currentEditor insertText:@"dev.third"];
  [sent removeAllObjects];
  MVPressReturn(pane.window);
  MVCheck(@"push: Return in the app's field before its types have come asks for them, and sends nothing", sent.count == 1 && [sent[0][@"name"] isEqual:@"pushes"] && [sent[0][@"app"] isEqual:@"dev.third"], sent.description);
  [pane.window makeFirstResponder:nil];
  // the chevron's menu: the app in front first, the person's own, then the rest the device lists, a UI test's runner not
  [pane showApps:@{@"op": @"apps",
                   @"apps": @[@{@"id": @"com.apple.Maps", @"name": @"Maps"}, @{@"id": @"dev.app", @"name": @"Shop"}, @{@"id": @"dev.appdyno.runner.xctrunner", @"name": @"appdyno"}]}];
  NSMenu *menu = [pane valueForKey:@"appMenu"];
  NSMutableArray *ids = [NSMutableArray array], *heads = [NSMutableArray array];
  for (NSMenuItem *item in menu.itemArray)
    if (item.representedObject) [ids addObject:item.representedObject];
    else if (!item.isSeparatorItem) [heads addObject:item.title];
  NSMenuItem *shop = [menu itemAtIndex:[menu indexOfItemWithRepresentedObject:@"dev.app"]];
  MVCheck(@"push: the chevron lists the app in front, the person's own, then the device's others, each once, by name with its id, and no UI test's runner", [ids isEqual:(@[@"dev.app", @"dev.other", @"com.apple.Maps"])] && [heads isEqual:(@[MVWord(@"In Front"), MVWord(@"Your Apps"), MVWord(@"Other Apps")])] && [under(shop) isEqual:@"Shop  dev.app"], [NSString stringWithFormat:@"%@ %@", ids, heads]);
  [sent removeAllObjects];
  NSDictionary *picked = [pane pick:@{@"app": @"dev.app"}];
  MVCheck(@"push: an app chosen there goes in the field by its name, and the pane asks at once what its id takes", [picked[@"app"] boolValue] && [app.stringValue isEqual:@"Shop"] && [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"pushes", @"app": @"dev.app"})] && !go.enabled, sent.description);
  [pane show:typesFor(@"dev.app")];
  [pane.window layoutIfNeeded];
  MVCheck(@"push: the type the pane chose for the app before does not hold this one to fewer fields", [type.titleOfSelectedItem isEqual:MVWord(@"Alert")] && [pane.state[@"fields"] isEqual:(@[@"title", @"body", @"data"])] && go.enabled, type.titleOfSelectedItem);
  [type selectItemAtIndex:2];
  [type sendAction:type.action to:type.target];
  MVCheck(@"push: and a rich push takes an image", [pane.state[@"fields"] containsObject:@"image"], nil);
  MVCheck(@"push: its control and fields say what they are to a screen reader", [type.accessibilityLabel isEqual:MVWord(@"Type of push")] && [[pane valueForKey:@"_inputs"][@"title"] accessibilityLabel].length > 0, nil);
  [sent removeAllObjects];
  NSTextField *title = [pane valueForKey:@"_inputs"][@"title"];
  NSTextField *data = [pane valueForKey:@"_inputs"][@"data"];
  title.stringValue = @"Order 42";
  data.stringValue = @"order=42\nkind=shipped";
  [pane.window makeFirstResponder:title];
  MVPressReturn(pane.window);
  NSDictionary *args = sent.lastObject[@"args"];
  NSDictionary *wanted = @{@"app": @"dev.app",
                           @"type": @"rich",
                           @"title": @"Order 42",
                           @"data": @{@"order": @"42", @"kind": @"shipped"}};
  MVCheck(@"push: Return sends what the type takes, and only what was filled", sent.count == 1 && [args isEqual:wanted], [args description]);
  MVCheck(@"push: and Send waits for the answer", !go.enabled, nil);
  NSString *refusal = @"payload replaces the fields: give one or the other";
  [pane show:@{@"op": @"answer",
               @"name": @"push",
               @"ok": @NO,
               @"text": refusal}];
  MVCheck(@"push: a refusal is shown whole, and Send is ready again", [pane.answer.said isEqual:MVWord(refusal)] && go.enabled, pane.answer.said);
  // an emulator's tapped push read Açıldı: and went on in English after it
  NSString *tapped = MVInTurkish(@"Opened dev.app as a tapped push, with 2 data keys as extras");
  // and one with no data says so, not "0 data keys"
  NSString *bare = MVInTurkish(@"Opened dev.app as a tapped push, with no data");
  MVCheck(@"push: what an Android device says of a tapped push is said whole in Turkish, with data or none", [tapped isEqual:@"dev.app bir bildirime dokunulmuş gibi açıldı, ek olarak 2 veri anahtarıyla"] && [bare isEqual:@"dev.app bir bildirime dokunulmuş gibi açıldı, verisiz"], [NSString stringWithFormat:@"%@ | %@", tapped, bare]);
  [window pokeClick:@"pushMode:1"];
  MVPump(0.1);
  NSTextView *payload = [pane valueForKey:@"_payload"];
  MVCheck(@"push: the payload starts from the op's own template for the type", [payload.string containsString:@"\"mutable-content\" : 1"], payload.string);
  [sent removeAllObjects];
  [go performClick:nil];
  MVCheck(@"push: a payload goes alone, as the op takes it", [sent.lastObject[@"args"][@"payload"] isEqual:payload.string] && !sent.lastObject[@"args"][@"title"], [sent.lastObject description]);
  checkToken(pane, sent);
  // an iPhone takes none: why, whole, where the note stopped at three lines and cut its end
  NSString *why = @"An iPhone takes a push only from Apple's servers, once APNs is set up with appdyno push setup apns in Terminal. Until then, open the app's link in Links, or send the push to a simulator.";
  [pane show:@{@"op": @"answer",
               @"name": @"push",
               @"asked": @"dev.app",
               @"types": @[@{@"type": @"alert", @"why": why}, @{@"type": @"tapped", @"why": why}]}];
  [pane.window layoutIfNeeded];
  NSString *none = [NSString stringWithFormat:@"%@, %@: %@", MVWord(@"Alert"), MVWord(@"Tapped"), MVSentence(why)];
  MVCheck(@"push: why an iPhone takes none is said whole, and nothing can be sent", [cannot.stringValue isEqual:none] && whole(cannot) && !go.enabled && [pane.state[@"fields"] count] == 0, [NSString stringWithFormat:@"%.0f high: %@", NSHeight(cannot.frame), cannot.stringValue]);
  MVCheck(@"push: and the pane still stands in its width", !outOfLine(pane), outOfLine(pane));
  checkInHub();
  checkInTurkish();
}
