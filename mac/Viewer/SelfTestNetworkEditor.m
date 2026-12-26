// The editor of a request by itself, and a new request in the Network window of a pane kept behind: written in the card's
// place, sent from this Mac, refused, left for another request, and its row chosen as it comes.
#import "NetworkEditor.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSString *const kSigned = @"https://a.test/x?sig=a%2Fb&q=ka%C4%9F%C4%B1t&e#top";

static NSTextField *_Nullable field(NSView *view, NSString *name) {
  return (NSTextField *)MVFindNamed(view, name);
}

/// The field under a view that says these words.
static NSTextField *_Nullable saying(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:words]) return (NSTextField *)view;
  for (NSView *child in view.subviews) {
    NSTextField *found = saying(child, words);
    if (found) return found;
  }
  return nil;
}

static void press(NSView *_Nullable view, NSString *name) {
  NSButton *button = view ? MVFindControl(view, name) : nil;
  [button sendAction:button.action to:button.target];
}

/// An editor in a window of its own, open on a paused request with that address and body.
static MVRequestEditor *paused(NSWindow **window, NSString *url, NSString *body, NSMutableArray<NSDictionary *> *sent) {
  *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 500, 500) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
  (*window).releasedWhenClosed = NO;
  MVRequestEditor *editor = [[MVRequestEditor alloc] initWithFrame:NSMakeRect(0, 0, 500, 500)];
  [(*window).contentView addSubview:editor];
  editor.onSend = ^(NSDictionary *control) {
    [sent addObject:control];
  };
  [editor showEntry:@{@"id": @"7",
                      @"holding": @{@"at": @"request", @"key": @"1-7"}}];
  [editor showHeld:@{@"id": @7,
                     @"at": @"request",
                     @"method": @"POST",
                     @"url": url,
                     @"headers": @[@{@"name": @"Accept", @"value": @"*/*"}],
                     @"body": body,
                     @"size": @(body.length)}];
  [editor layoutSubtreeIfNeeded];
  return editor;
}

static void checkQuery(void) {
  NSWindow *window = nil;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVRequestEditor *editor = paused(&window, kSigned, @"", sent);
  NSTextField *url = field(editor, @"networkHeldUrl"), *second = field(editor, @"networkHeldQuery.1.value");
  BOOL read = [field(editor, @"networkHeldQuery.0.value").stringValue isEqual:@"a/b"] && [second.stringValue isEqual:@"kağıt"] && [field(editor, @"networkHeldQuery.2.name").stringValue isEqual:@"e"];
  MVTypeIn(second, @"mavi & al");
  MVCheck(@"editor: a query is read in rows, and a row changed writes itself into the address, each other pair as it was sent", read && [url.stringValue isEqual:@"https://a.test/x?sig=a%2Fb&q=mavi%20%26%20al&e#top"], url.stringValue);
  // a server reads a + as a space: one that is meant stays %2B as its row is changed, and one that is a space reads so
  MVTypeIn(url, @"https://a.test/x?from=10:00%2B03:00&q=a+b");
  NSTextField *from = field(editor, @"networkHeldQuery.0.value");
  BOOL plus = [from.stringValue isEqual:@"10:00+03:00"] && [field(editor, @"networkHeldQuery.1.value").stringValue isEqual:@"a b"];
  MVTypeIn(from, @"11:00+03:00");
  MVCheck(@"editor: a plus in a query's value goes as one, and a space written as a plus is read as a space", plus && [url.stringValue isEqual:@"https://a.test/x?from=11:00%2B03:00&q=a+b"], url.stringValue);
  MVTypeIn(url, @"https://a.test/x?page=2");
  BOOL follows = [field(editor, @"networkHeldQuery.0.name").stringValue isEqual:@"page"] && !field(editor, @"networkHeldQuery.1.name");
  press(editor, @"networkHeldQuery.0.remove");
  MVCheck(@"editor: the rows follow an address as it is typed, and the last of them taken out leaves no question mark", follows && [url.stringValue isEqual:@"https://a.test/x"], url.stringValue);
}

/// Headers pasted into the name of a row through the field's own editor, from a board of the test's own.
static void checkPaste(void) {
  NSWindow *window = nil;
  MVRequestEditor *editor = paused(&window, @"https://a.test/x", @"", [NSMutableArray array]);
  press(editor, @"networkFormHeaders");
  MVWriteHeaders(editor, @[@[@"Accept", @"*/*"], @[@"", @""]]);
  NSTextField *name = field(editor, @"networkHeldHeader.1.name");
  [window makeFirstResponder:name];
  NSPasteboard *board = [NSPasteboard pasteboardWithUniqueName];
  [board setString:@"X-One: 1\nX-Two: a:b\n" forType:NSPasteboardTypeString];
  [(NSTextView *)name.currentEditor readSelectionFromPasteboard:board];
  [board releaseGlobally];
  MVCheck(@"editor: headers pasted into a name are a row each", [MVHeaderLines(editor) isEqual:@"Accept: */*\nX-One: 1\nX-Two: a:b"], MVHeaderLines(editor));
}

static void checkFormat(void) {
  NSWindow *window = nil;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  NSString *flat = @"{\"n\":1,\"all\":[true]}";
  MVRequestEditor *editor = paused(&window, @"https://a.test/x", flat, sent);
  NSTextView *body = (NSTextView *)MVFindNamed(editor, @"networkHeldBody");
  NSButton *format = MVFindControl(editor, @"networkHeldFormat"), *same = MVFindControl(editor, @"networkReleaseSame");
  BOOL offered = !format.hidden, untouched = same.hidden;
  press(editor, @"networkHeldFormat");
  NSString *set = body.string;
  NSError *error = nil;
  id was = [NSJSONSerialization JSONObjectWithData:[flat dataUsingEncoding:NSUTF8StringEncoding] options:0 error:&error];
  id now = [NSJSONSerialization JSONObjectWithData:[set dataUsingEncoding:NSUTF8StringEncoding] options:0 error:&error];
  BOOL lines = [set componentsSeparatedByString:@"\n"].count > 3 && [was isEqual:now];
  BOOL changed = !same.hidden;
  [body.undoManager undo];
  MVCheck(@"editor: Format sets a JSON body out with its values as they were, and Undo takes it back", offered && lines && [body.string isEqual:flat], [NSString stringWithFormat:@"offered %d: %@ | %@", offered, set, body.string]);
  body.string = @"{\"n\":";
  [body didChangeText];
  MVCheck(@"editor: Format is not offered for what is no whole JSON", format.hidden, body.string);
  press(editor, @"networkReleaseSame");
  MVCheck(@"editor: Send Unchanged is there once something changed, and lets a paused request go with no edit", untouched && changed && [sent isEqual:@[@{@"op": @"control",
                                                                                                                                                          @"name": @"networkRelease",
                                                                                                                                                          @"id": @7}]],
          sent.description);
}

/// A long body in one line, as a server sends JSON: the layout AppKit gives a text by itself took up to seconds for a key.
static void checkLong(void) {
  NSWindow *window = nil;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  NSMutableString *flat = [@"{\"items\":[" mutableCopy];
  for (int i = 0; flat.length < 300000; i++) [flat appendFormat:@"{\"id\":%d,\"name\":\"item %d\"},", i, i];
  [flat appendString:@"{}]}"];
  MVRequestEditor *editor = paused(&window, @"https://a.test/x", flat, sent);
  NSTextView *body = (NSTextView *)MVFindNamed(editor, @"networkHeldBody");
  double most = 0;
  body.selectedRange = NSMakeRange(2, 0);
  for (int i = 0; i < 5; i++) {
    double from = CACurrentMediaTime();
    [body insertText:@"a" replacementRange:body.selectedRange];
    [window displayIfNeeded];
    most = MAX(most, (CACurrentMediaTime() - from) * 1000);
  }
  MVCheck(@"editor: a body too long for its inks is laid out as a short one is, and holds what is typed", !body.textLayoutManager && [body.string hasPrefix:@"{\"aaaaaitems"], [NSString stringWithFormat:@"%@, a key in %.0f ms", body.textLayoutManager, most]);
}

/// Its line of tabs, in the longer language on the narrowest card, with all that can stand on it.
static void checkTabsNarrow(void) {
  MVTestTurkish(YES);
  MVRequestEditor *editor = [[MVRequestEditor alloc] initWithFrame:NSMakeRect(0, 0, 372, 240)];
  [editor showNew:@"https://a.test/"];
  MVWriteHeaders(editor, @[@[@"Accept", @"*/*"], @[@"X-One", @"1"]]);
  MVTypeIn(field(editor, @"networkHeldUrl"), @"https://a.test/?a=1&b=2");
  press(editor, @"networkFormBody");
  NSTextView *body = (NSTextView *)MVFindNamed(editor, @"networkHeldBody");
  body.string = @"{\"n\":1}";
  [body didChangeText];
  [editor layoutSubtreeIfNeeded];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSString *name in @[@"networkFormQuery", @"networkFormHeaders", @"networkFormBody", @"networkHeldFormat", @"networkNewSend", @"networkRepeatCancel"]) {
    NSView *part = MVFindNamed(editor, name);
    if (!part || !MVStands(part, editor) || NSWidth(part.frame) < part.intrinsicContentSize.width - 0.5) [cut addObject:[NSString stringWithFormat:@"%@ %@ of %.0f", name, NSStringFromRect(part.frame), part.intrinsicContentSize.width]];
  }
  CGFloat high = NSHeight(body.enclosingScrollView.bounds);
  // what it says of what it sends is read to its end, on as many lines as it takes
  NSTextField *says = saying(editor, editor.said);
  says.preferredMaxLayoutWidth = NSWidth(says.frame);
  CGFloat needs = says.intrinsicContentSize.height;
  if (!says || NSHeight(says.bounds) < needs - 0.5) [cut addObject:[NSString stringWithFormat:@"%@ %.0f of %.0f", editor.said, NSHeight(says.bounds), needs]];
  MVTestTurkish(NO);
  MVCheck(@"editor: on the narrowest and lowest card a new request has its tabs, Format and its buttons whole in Turkish, and room for its body", !cut.count && high >= 80, [NSString stringWithFormat:@"body %.0f; %@", high, [cut componentsJoinedByString:@"; "]]);
}

void MVCheckNetworkEditor(void) {
  checkQuery();
  checkPaste();
  checkFormat();
  checkLong();
  checkTabsNarrow();
}

static NSDictionary *listed(NSInteger to) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSInteger id = 1; id <= to; id++) [all addObject:MVNetworkRequest(id, @"GET", [NSString stringWithFormat:@"https://%@.test:8443/v1/%ld?x=1", id % 2 ? @"odd" : @"even", (long)id], 200, 20)];
  return MVNetworkProbing(all);
}

static NSDictionary *answered(BOOL okay, NSString *text, NSNumber *_Nullable row) {
  NSMutableDictionary *m = [@{@"op": @"answer",
                              @"name": @"network",
                              @"ok": @(okay),
                              @"new": @YES,
                              @"text": text} mutableCopy];
  m[@"sent"] = row;
  return m;
}

static NSString *chosen(MVNetworkPane *pane) {
  return [((MVNetworkTable *)[pane valueForKey:@"_list"]).selectedKeys componentsJoinedByString:@" "];
}

/// The editor of a new request, while it stands in the window.
static MVRequestEditor *_Nullable writing(MVNetworkPane *pane) {
  NSView *send = MVFindNamed(pane, @"networkNewSend");
  while (send && ![send isKindOfClass:MVRequestEditor.class]) send = send.superview;
  return send && MVStands(send, pane) ? (MVRequestEditor *)send : nil;
}

/// Where it is offered, and why not where it is off.
static void checkOffer(MVNetworkPane *pane) {
  NSMenuItem *item = MVNetworkBarItem(@"networkNew", pane);
  BOOL keyed = [item.keyEquivalent isEqual:@"c"] && item.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagOption);
  BOOL off = ![pane validateMenuItem:item] && [item.toolTip isEqual:MVWord(@"Requires an active capture")];
  [pane show:MVNetworkProbing(@[])];
  BOOL none = ![pane validateMenuItem:item] && [item.toolTip isEqual:MVWord(@"A new request goes to an address the app has called. It has called none yet.")];
  [pane writeNew];
  BOOL shut = !writing(pane);
  [pane show:listed(3)];
  MVCheck(@"new: New Request is in the menu bar by ⌥⌘C, off with why before a capture runs and before the app has called an address", keyed && off && none && shut && [pane validateMenuItem:item] && !item.toolTip.length, [NSString stringWithFormat:@"key %d, off %d, none %d, shut %d, %@", keyed, off, none, shut, item.toolTip]);
}

static void checkSent(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane chooseRequest:@"2"];
  [pane choose:@"networkNew"];
  MVPump(0.05);
  MVRequestEditor *editor = writing(pane);
  NSTextField *url = field(editor, @"networkHeldUrl");
  MVCheck(@"new: it opens in the card's place on the address of the request chosen, the keyboard after it", editor && [url.stringValue isEqual:@"https://even.test:8443/"] && url.currentEditor.selectedRange.location == url.stringValue.length && [editor.said isEqual:MVWord(@"This Mac sends it, without the app's session and cookies.")], url.stringValue);
  MVTypeIn(url, @"https://even.test:8443/v1/new?a=1");
  [pane show:listed(4)];
  BOOL stays = writing(pane) == editor && [url.stringValue hasSuffix:@"/v1/new?a=1"];
  [sent removeAllObjects];
  press(editor, @"networkNewSend");
  NSDictionary *control = @{@"op": @"control",
                            @"name": @"networkNew",
                            @"method": @"GET",
                            @"url": @"https://even.test:8443/v1/new?a=1",
                            @"headers": @"",
                            @"body": @""};
  MVCheck(@"new: as more requests come it stands as typed, and Send tells the parent what it holds", stays && [sent isEqual:@[control]], sent.description);
  NSString *why = @"The app has not called even.test in this capture. A new request goes only to an address it has called.";
  [pane show:answered(NO, why, nil)];
  MVAnswerView *foot = pane.answer;
  MVCheck(@"new: refused, the editor says why itself and what was typed stands", writing(pane) == editor && [editor.wrong isEqual:MVSentence(why)] && foot.hidden && [url.stringValue hasSuffix:@"/v1/new?a=1"], [NSString stringWithFormat:@"%@, foot %d", editor.wrong, !foot.hidden]);
  [pane chooseRequest:@"3"];
  BOOL left = !writing(pane) && [pane.detail containsString:@"/v1/3"];
  [pane choose:@"networkNew"];
  MVCheck(@"new: another request chosen has the card, and the draft is there as New Request is chosen again", left && writing(pane) == editor && [url.stringValue hasSuffix:@"/v1/new?a=1"], url.stringValue);
  press(editor, @"networkNewSend");
  [pane show:answered(YES, @"Sent from this Mac", @5)];
  [pane show:listed(5)];
  MVCheck(@"new: sent, its row is chosen and has the card", !writing(pane) && [chosen(pane) isEqual:@"5"] && [pane.detail containsString:@"/v1/5"], chosen(pane));
  [pane choose:@"networkNew"];
  MVCheck(@"new: the next one begins anew", [url.stringValue isEqual:@"https://odd.test:8443/"], url.stringValue);
  press(editor, @"networkNewSend");
  [pane chooseRequest:@"1"];
  [pane show:answered(YES, @"Sent from this Mac", @6)];
  [pane show:listed(6)];
  MVCheck(@"new: a person who went on to another request is left at it", [chosen(pane) isEqual:@"1"] && !writing(pane), chosen(pane));
}

static void checkAlone(MVNetworkPane *pane) {
  [pane chooseRequest:@""];
  [pane choose:@"networkNew"];
  MVRequestEditor *editor = writing(pane);
  BOOL latest = [field(editor, @"networkHeldUrl").stringValue isEqual:@"https://even.test:8443/"];
  press(editor, @"networkRepeatCancel");
  NSView *card = [pane valueForKey:@"_detailView"];
  MVCheck(@"new: with no request chosen it opens on the latest address, and Cancel puts the card away", latest && !writing(pane) && card.hidden, [NSString stringWithFormat:@"latest %d, card hidden %d", latest, card.hidden]);
  [pane choose:@"networkRules"];
  [pane choose:@"networkNew"];
  MVCheck(@"new: with the rules open it takes their place", writing(pane) != nil && ![[pane valueForKey:@"_onRules"] boolValue], nil);
  press(writing(pane), @"networkRepeatCancel");
}

/// The capture ends under a form: nothing can be sent, and what was written waits for the next one.
static void checkOver(MVNetworkPane *pane) {
  [pane chooseRequest:@""];
  [pane choose:@"networkNew"];
  MVTypeIn(field(writing(pane), @"networkHeldUrl"), @"https://even.test:8443/kept");
  NSMutableDictionary *over = [listed(4) mutableCopy];
  over[@"capturing"] = @NO;
  over[@"was"] = @"probe";
  over[@"kept"] = @YES;
  [pane show:over];
  NSView *card = [pane valueForKey:@"_detailView"];
  BOOL left = !writing(pane) && card.hidden;
  [pane show:listed(4)];
  BOOL shut = !writing(pane);
  [pane choose:@"networkNew"];
  NSTextField *url = field(writing(pane), @"networkHeldUrl");
  MVCheck(@"new: as the capture ends the form goes with it, and the draft is there in the next one", left && shut && [url.stringValue isEqual:@"https://even.test:8443/kept"], [NSString stringWithFormat:@"left %d, shut %d, %@", left, shut, url.stringValue]);
  [pane show:MVNetworkProbing(@[])];
  MVCheck(@"new: a list cleared leaves the form open", writing(pane) != nil && [url.stringValue hasSuffix:@"/kept"], url.stringValue);
  press(writing(pane), @"networkRepeatCancel");
}

/// The first words of the editor stand at one height whatever it holds: a new request, one sent again, one or an answer
/// held on its way.
static void checkTitles(void) {
  NSMutableArray<NSString *> *stood = [NSMutableArray array];
  NSMutableSet<NSString *> *heights = [NSMutableSet set];
  NSDictionary *held = @{@"id": @1,
                         @"method": @"GET",
                         @"url": @"https://api.test/v1/items"};
  for (NSUInteger kind = 0; kind < 4; kind++) {
    MVRequestEditor *editor = [[MVRequestEditor alloc] initWithFrame:NSMakeRect(0, 0, 560, 500)];
    if (kind == 0) [editor showNew:@""];
    else if (kind == 1) [editor showRepeat:held];
    else [editor showEntry:@{@"id": @1,
                             @"holding": @{@"at": kind == 2 ? @"request" : @"response", @"key": @"1-1"}}];
    [editor layoutSubtreeIfNeeded];
    NSView *title = MVViewNamed(editor, @"networkEditorTitle");
    NSRect at = [title convertRect:title.bounds toView:editor];
    NSString *said = [NSString stringWithFormat:@"%.0f, %.0f high", editor.isFlipped ? NSMinY(at) : NSHeight(editor.frame) - NSMaxY(at), NSHeight(at)];
    [heights addObject:said];
    [stood addObject:said];
  }
  MVCheck(@"editor: its title stands on one line whatever it holds, new, sent again or held", heights.count == 1, [stood componentsJoinedByString:@" | "]);
}

void MVCheckNetworkNew(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    if ([message[@"name"] isEqual:@"networkNew"]) [sent addObject:message];
  };
  [pane openWindow:YES];
  checkOffer(pane);
  checkSent(pane, sent);
  checkAlone(pane);
  checkOver(pane);
  checkTitles();
  [pane leaveHome];
}
