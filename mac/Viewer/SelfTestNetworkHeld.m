// A request a rule holds, in the Network pane of a window kept behind: its row, its parts asked for once, its editor on
// the card, and what the send and failure actions emit.
#import "NetworkHeld.h"
#import "Place.h"
#import "Present.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// A view of that kind under another.
static id _Nullable MVFindKind(NSView *view, Class kind) {
  if ([view isKindOfClass:kind]) return view;
  for (NSView *child in view.subviews) {
    id found = MVFindKind(child, kind);
    if (found) return found;
  }
  return nil;
}

/// A view by its name under another.
static NSView *_Nullable MVFindNamed(NSView *view, NSString *name) {
  if ([view.identifier isEqual:name]) return view;
  for (NSView *child in view.subviews) {
    NSView *found = MVFindNamed(child, name);
    if (found) return found;
  }
  return nil;
}

/// More time for a held request: Add 30 s by a real click; its time standing still while a field, clicked, has the
/// keyboard, its holder asked for the seconds typed; and none past the longest a pause is.
static void checkLonger(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent, MVNetworkHeldView *editor, NSDictionary *entry) {
  NSISO8601DateFormatter *iso = [NSISO8601DateFormatter new];
  iso.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
  NSDictionary * (^heldUntil)(NSDate *) = ^(NSDate *until) {
    NSMutableDictionary *e = [entry mutableCopy];
    e[@"holding"] = @{@"at": @"request", @"until": [iso stringFromDate:until], @"key": @"9-3"};
    return @{@"op": @"network",
             @"capturing": @"probe",
             @"since": @1793000000000,
             @"bodies": @YES,
             @"entries": @[e]};
  };
  NSDate *soon = [NSDate dateWithTimeIntervalSinceNow:4.4];
  [pane show:heldUntil(soon)];
  [sent removeAllObjects];
  [window pokeClick:@"networkHoldLonger"];
  MVPump(0.1);
  NSDictionary *longer = @{@"op": @"control",
                           @"name": @"networkHoldLonger",
                           @"id": @12,
                           @"ms": @30000};
  MVCheck(@"held: Add 30 s, clicked, asks its holder for 30 s more", [sent isEqual:@[longer]], sent.description);
  // a field clicked has the keyboard: the seconds shown stand, and its holder is asked each second for one more. Its
  // window poses as the one in use, as a person's click into it makes it
  id<MVKeptBehind> home = [editor.window conformsToProtocol:@protocol(MVKeptBehind)] ? (id<MVKeptBehind>)editor.window : nil;
  BOOL posed = home.poses;
  home.poses = YES;
  [sent removeAllObjects];
  [window pokeClick:@"networkHeldUrl"];
  // its clock's next tick, a second on at most, stops its time
  NSString *stops = MVWord(@"The timer stops while you edit.");
  MVPumpUntil(3, ^BOOL {
    return [[editor valueForKey:@"editing"] boolValue] && [editor.said containsString:stops];
  });
  BOOL clicked = [[editor valueForKey:@"editing"] boolValue];
  NSString *froze = editor.said;
  MVLook(window, @"held-typing");
  // what it says stands for all of 2.1 s, and its holder is asked twice in that time or a little after, once a tick
  NSPredicate *eachSecond = [NSPredicate predicateWithFormat:@"name == 'networkHoldLonger' AND ms == 1000"];
  MVPump(2.1);
  MVPumpUntil(2, ^BOOL {
    return [sent filteredArrayUsingPredicate:eachSecond].count >= 2;
  });
  NSString *still = editor.said;
  NSArray *asked = [sent filteredArrayUsingPredicate:eachSecond];
  [editor.window makeFirstResponder:nil];
  home.poses = posed;
  // and runs again from the tick after the field is left
  MVPumpUntil(3, ^BOOL {
    return ![editor.said isEqual:froze] && ![editor.said containsString:stops];
  });
  NSString *goes = editor.said;
  MVCheck(@"held: a field clicked, its time stands still and says so, its holder asked for each second typed; it runs again as the field is left", clicked && [froze containsString:MVWord(@"The timer stops while you edit.")] && [still isEqual:froze] && asked.count >= 2 && ![goes isEqual:froze] && ![goes containsString:MVWord(@"The timer stops while you edit.")], [NSString stringWithFormat:@"clicked %d; %@ | %@ | %@; %@", clicked, froze, still, goes, sent]);
  // held as long as a pause can be: no more is given, and it says why
  NSDate *last = [NSDate dateWithTimeIntervalSinceNow:20];
  [pane show:heldUntil(last)];
  [pane show:@{@"op": @"network",
               @"held": @{@"id": @12, @"at": @"request", @"method": @"POST", @"url": @"https://pay.test/v1/charge", @"headers": @[], @"size": @0, @"until": @0, @"most": @(last.timeIntervalSince1970 * 1000)}}];
  NSButton *more = MVFindControl(pane, @"networkHoldLonger");
  MVCheck(@"held: at the longest a pause is, Add 30 s is off and the editor says why", !more.enabled && [editor.said containsString:MVWord(@"A request is paused for 10 minutes at most")], editor.said);
  MVLook(window, @"held-most");
}

/// A request sent again from this Mac: Repeat as it was, and Edit and Repeat through the card's editor, which waits for
/// the answer, stands as typed where refused and closes where sent.
static void checkRepeat(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent, MVNetworkHeldView *editor, NSTextView *body) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  // a request sent again from this Mac: Repeat as it was, and Edit and Repeat through the card's editor, from its Actions
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": @[@{@"id": @20,
                               @"method": @"POST",
                               @"url": @"https://shop.test/v1/order",
                               @"status": @201,
                               @"ms": @40}]}];
  MVChooseRowForSetUp(list, @"POST /v1/order");
  MVPump(0.1);
  [sent removeAllObjects];
  [pane choose:@"networkRepeat"];
  MVPump(0.1);
  MVCheck(@"repeat: Repeat asks for the request chosen sent again as it was", [sent containsObject:@{@"op": @"control",
                                                                                                     @"name": @"networkRepeat",
                                                                                                     @"id": @20}],
          sent.description);
  [sent removeAllObjects];
  [pane choose:@"networkEditRepeat"];
  MVPump(0.1);
  MVCheck(@"repeat: Edit and Repeat asks for its parts", [sent containsObject:@{@"op": @"control",
                                                                                @"name": @"networkRepeatForm",
                                                                                @"id": @20}],
          sent.description);
  [pane show:@{@"op": @"network",
               @"repeat": @{@"id": @20,
                            @"at": @"request",
                            @"method": @"POST",
                            @"url": @"https://shop.test/v1/order",
                            @"headers": @[@{@"name": @"Content-Type", @"value": @"application/json"}],
                            @"body": @"{\"n\":1}",
                            @"size": @7,
                            @"until": @0}}];
  MVCheck(@"repeat: its editor opens on its parts, to send again", MVStands(editor, pane) && [editor.said isEqual:MVWord(@"This Mac sends it, so its session and cookies may not be the device's.")], editor.said);
  MVCheck(@"repeat: its editor has no Show Real Values, which would not ask for its parts again", MVFindControl(pane, @"networkHeldReal").isHiddenOrHasHiddenAncestor, nil);
  [sent removeAllObjects];
  body.string = @"{\"n\":2}";
  [window pokeClick:@"networkRepeatSend"];
  MVPump(0.1);
  NSButton *again = MVFindControl(pane, @"networkRepeatSend");
  BOOL waits = sent.count == 1 && [sent[0][@"name"] isEqual:@"networkRepeat"] && [sent[0][@"body"] isEqual:@"{\"n\":2}"] && MVStands(editor, pane) && !again.enabled;
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"That address is not a URL",
               @"id": @20}];
  BOOL kept = MVStands(editor, pane) && again.enabled && [body.string isEqual:@"{\"n\":2}"];
  // sent again by a person, and this time it goes
  [window pokeClick:@"networkRepeatSend"];
  MVPump(0.1);
  // while it waits, what another act was answered, a rule saved, is not its answer
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Rule saved"}];
  BOOL waitsOn = MVStands(editor, pane) && !again.enabled;
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Sent again from this Mac",
               @"id": @20}];
  MVCheck(@"repeat: Send Again sends what the editor holds and waits: refused, it stands as typed to send again; sent, the card is the request's again", waits && kept && editor.hidden, sent.description);
  MVCheck(@"repeat: while Send Again waits, an answer to another act leaves its editor waiting; its own request's answer closes it", waitsOn, nil);
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": @[@{@"id": @21,
                               @"method": @"POST",
                               @"url": @"https://shop.test/v1/order",
                               @"status": @201,
                               @"ms": @90,
                               @"how": @"resent",
                               @"again": @20}]}];
  MVCheck(@"repeat: what came back is a row of its own, sent again from this Mac", [pane.rows.firstObject.symbol isEqual:@"arrow.clockwise.circle.fill"] && [pane.rows.firstObject.detail containsString:MVWord(@"Sent again from this Mac")], pane.rows.firstObject.detail);
}

/// Exercise the editor independently of permissions to post mouse events.
static void checkEditorSize(void) {
  MVNetworkHeldView *editor = [[MVNetworkHeldView alloc] initWithFrame:NSMakeRect(0, 0, 400, 240)];
  [editor showEntry:@{@"id": @"7",
                      @"holding": @{@"at": @"request", @"key": @"1-7"}}];
  [editor showHeld:@{@"id": @7,
                     @"at": @"request",
                     @"method": @"GET",
                     @"url": @"https://example.test",
                     @"size": @0}];
  NSButton *go = MVFindControl(editor, @"networkRelease");
  NSTextView *body = (NSTextView *)MVFindNamed(editor, @"networkHeldBody");
  [editor layoutSubtreeIfNeeded];
  CGFloat shortBody = NSHeight(body.enclosingScrollView.bounds);
  BOOL actions = MVStands(go, editor) && MVStands(MVFindControl(editor, @"networkHoldLonger"), editor);
  [editor setFrameSize:NSMakeSize(540, 640)];
  [editor layoutSubtreeIfNeeded];
  CGFloat tallBody = NSHeight(body.enclosingScrollView.bounds);
  MVCheck(@"held: the actions stay in a short card and the body editor grows in a tall one", actions && shortBody >= 80 && tallBody >= shortBody + 150, [NSString stringWithFormat:@"body %.0f to %.0f pt, actions %d", shortBody, tallBody, actions]);
  NSMutableArray *sent = [NSMutableArray array];
  editor.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  NSTextField *url = (NSTextField *)MVFindNamed(editor, @"networkHeldUrl");
  NSTextField *method = (NSTextField *)MVFindNamed(editor, @"networkHeldMethod");
  NSTextField *issue = (NSTextField *)MVFindNamed(editor, @"networkHeldIssue");
  NSTextView *headers = (NSTextView *)MVFindNamed(editor, @"networkHeldHeaders");
  body.string = @"test";
  body.selectedRange = NSMakeRange(2, 1);
  [editor showHeld:@{@"id": @7,
                     @"at": @"request",
                     @"method": @"GET",
                     @"url": @"https://example.test",
                     @"size": @0}];
  MVCheck(@"held: a refresh leaves the selection in the edited body alone", [body.string isEqual:@"test"] && NSEqualRanges(body.selectedRange, NSMakeRange(2, 1)), NSStringFromRange(body.selectedRange));
  method.stringValue = @"G ET";
  [go sendAction:go.action to:go.target];
  BOOL badMethod = [issue.stringValue isEqual:MVWord(@"Enter an HTTP method, like GET or POST.")];
  method.stringValue = @"GET";
  url.stringValue = @"https://";
  [url sendAction:url.action to:url.target];
  MVCheck(@"held: an invalid method or an incomplete address stops both the button and Return before anything is sent", badMethod && [issue.stringValue isEqual:MVWord(@"Enter a full URL, including the host.")] && !sent.count, issue.stringValue);
  url.stringValue = @"https://example.test";
  headers.string = @"X-Tag: a:b\n\nBad Header: test";
  [go sendAction:go.action to:go.target];
  NSString *why = MVFormat(@"Use Name: value on header line %@.", @[@"3"]);
  MVCheck(@"held: a malformed header is selected by line, with no value in the warning and no lost body", !sent.count && [issue.stringValue isEqual:why] && [[headers.string substringWithRange:headers.selectedRange] isEqual:@"Bad Header: test"] && [body.string isEqual:@"test"] && go.enabled, issue.stringValue);
  headers.string = @"X-Tag: a:b\nAccept: */*";
  body.string = @"@notes.txt";
  [go sendAction:go.action to:go.target];
  BOOL fileBody = !sent.count && [issue.stringValue isEqual:MVWord(@"An edited body cannot start with @. The editor accepts text only.")] && [body.string isEqual:@"@notes.txt"] && go.enabled;
  MVCheck(@"held: an edited body that starts with @ is stopped at the body, as the parent would refuse it", fileBody, issue.stringValue);
  body.string = @"test";
  [go sendAction:go.action to:go.target];
  [url sendAction:url.action to:url.target];
  MVCheck(@"held: Return in a field cannot submit again while the first send is pending", sent.count == 1 && !go.enabled && [editor.said isEqual:MVWord(@"Sending…")] && issue.isHiddenOrHasHiddenAncestor, sent.description);
  [editor showEntry:@{@"id": @7,
                      @"holding": @{@"at": @"answer", @"key": @"1-8"}}];
  [editor showHeld:@{@"id": @7,
                     @"at": @"answer",
                     @"status": @201,
                     @"size": @0}];
  NSTextField *status = (NSTextField *)MVFindNamed(editor, @"networkHeldStatus");
  for (NSString *invalid in @[@"99", @"200x", @"600", @"2e2"]) {
    status.stringValue = invalid;
    [status sendAction:status.action to:status.target];
  }
  MVCheck(@"held: a status is three decimal digits in range", sent.count == 1 && [issue.stringValue isEqual:MVWord(@"Enter an HTTP status from 100 to 599.")] && go.enabled, issue.stringValue);
  status.stringValue = @"503";
  [status sendAction:status.action to:status.target];
  MVCheck(@"held: a corrected response can be sent immediately", sent.count == 2 && [sent.lastObject[@"status"] isEqual:@"503"] && !sent.lastObject[@"method"], sent.description);
}

void MVCheckNetworkHeld(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkEditorSize();
  // as the parent writes a time, to the millisecond
  NSISO8601DateFormatter *iso = [NSISO8601DateFormatter new];
  iso.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
  NSString *until = [iso stringFromDate:[NSDate dateWithTimeIntervalSinceNow:24.6]];
  NSDictionary *held = @{@"id": @12,
                         @"method": @"POST",
                         @"url": @"https://pay.test/v1/charge",
                         @"inFlight": @YES,
                         @"ms": @400,
                         @"holding": @{@"at": @"request", @"until": until, @"key": @"9-3"}};
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": @[held]}];
  MVRow *row = pane.rows.firstObject;
  // the capture's total is what ended, as the parent counts it: a held request is under way, in the list and its count
  MVCheck(@"held: a held request is counted with the requests it stands among", [[pane valueForKey:@"_total"] integerValue] == 1, [[pane valueForKey:@"_total"] description]);
  MVCheck(@"held: its row stands still with a pause mark, and says it is paused", [row.symbol isEqual:@"pause.circle.fill"] && !row.spins && [row.detail isEqual:MVWord(@"Request paused")], row.detail);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [sent removeAllObjects];
  for (NSAccessibilityCustomAction *act in list.rowActions(row))
    if ([act.name isEqual:MVWord(@"Pause Answers Like This")]) act.handler();
  MVCheck(@"held: a row's Pause Answers Like This asks for a rule that holds the answers of what is like it", [sent isEqual:@[@{@"op": @"control",
                                                                                                                                @"name": @"networkHoldFrom",
                                                                                                                                @"id": @12,
                                                                                                                                @"answer": @YES}]],
          sent.description);
  [sent removeAllObjects];
  MVChooseRowForSetUp(list, @"POST /v1/charge");
  MVPump(0.1);
  NSDictionary *asked = @{@"op": @"control",
                          @"name": @"networkHeld",
                          @"id": @12};
  MVCheck(@"held: chosen, its parts are asked for once, to edit", [sent containsObject:asked], sent.description);
  MVNetworkHeldView *editor = MVFindKind(pane, MVNetworkHeldView.class);
  NSButton *go = MVFindControl(pane, @"networkRelease");
  if (!editor) {
    MVCheck(@"held: its card has the editor of a held request", NO, nil);
    return;
  }
  MVCheck(@"held: its card says its time left, and lets nothing go before its parts are read", MVStands(editor, pane) && [editor.said hasPrefix:MVFormat(@"The original request will be sent in %@ s.", @[@"25"])] && [go.title isEqual:MVWord(@"Send Request")] && !go.enabled, editor.said);
  NSDictionary *hidden = @{@"id": @12,
                           @"at": @"request",
                           @"method": @"POST",
                           @"url": @"https://pay.test/v1/charge",
                           @"headers": @[@{@"name": @"Authorization", @"value": @"•••"}, @{@"name": @"Content-Type", @"value": @"application/json"}],
                           @"body": @"{\"amount\":5}",
                           @"size": @12,
                           @"until": @0};
  [pane show:@{@"op": @"network", @"held": hidden}];
  NSTextView *headers = (NSTextView *)MVFindNamed(pane, @"networkHeldHeaders"), *body = (NSTextView *)MVFindNamed(pane, @"networkHeldBody");
  MVCheck(@"held: its headers stand a line each, a hidden one hidden, and its body to edit", [headers.string isEqual:@"Authorization: •••\nContent-Type: application/json"] && [body.string isEqual:@"{\"amount\":5}"] && body.editable && go.enabled, headers.string);
  body.string = @"{\"amount\":9}";
  headers.string = @"Authorization: •••\nContent-Type: text/plain";
  // The next read may already hold the response, without an intervening unpaused row.
  NSMutableDictionary *next = [held mutableCopy];
  NSString *later = [iso stringFromDate:[NSDate dateWithTimeIntervalSinceNow:55]];
  void (^refresh)(NSString *) = ^(NSString *side) {
    next[@"holding"] = @{@"at": side, @"until": later, @"key": @"9-3"};
    [pane show:@{@"op": @"network",
                 @"capturing": @"probe",
                 @"since": @1793000000000,
                 @"bodies": @YES,
                 @"entries": @[[next copy]]}];
  };
  [sent removeAllObjects];
  refresh(@"request");
  MVCheck(@"held: extending the deadline keeps edits without asking for the same form again", ![sent containsObject:asked] && [body.string isEqual:@"{\"amount\":9}"], sent.description);
  refresh(@"answer");
  refresh(@"answer");
  [pane show:@{@"op": @"network", @"held": hidden}];
  NSArray *reads = [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'networkHeld'"]];
  MVCheck(@"held: a response on the same request asks once and ignores a late request form", [reads isEqual:@[asked]] && !go.enabled && !body.string.length && !headers.string.length && [go.title isEqual:MVWord(@"Send Response")], sent.description);
  [pane show:@{@"op": @"network",
               @"held": @{@"id": @12, @"at": @"answer", @"status": @201, @"headers": @[], @"body": @"created", @"size": @7}}];
  MVCheck(@"held: the response is ready only when its own form arrives", go.enabled && [body.string isEqual:@"created"] && [((NSTextField *)MVFindNamed(pane, @"networkHeldStatus")).stringValue isEqual:@"201"], body.string);
  refresh(@"request");
  [pane show:@{@"op": @"network", @"held": hidden}];
  body.string = @"{\"amount\":9}";
  headers.string = @"Authorization: •••\nContent-Type: text/plain";
  // a hidden value cannot be sent, and the refusal says to show real values, which the editor has in sight: what was
  // typed stays as they come
  NSButton *shows = MVFindControl(pane, @"networkHeldReal");
  MVCheck(@"held: its editor has Show Real Values in sight, off", shows && shows.state == NSControlStateValueOff && MVStands(shows, pane), shows.title);
  [sent removeAllObjects];
  // by its own click, as Data's switch is: a window kept behind takes a posted click on a checkbox only as one that
  // brings it forward, as it does a person's
  [shows performClick:nil];
  MVPump(0.1);
  MVCheck(@"held: its Show Real Values turns them on for the pane, and asks for its parts as they were sent", pane.real && shows.state == NSControlStateValueOn && [sent containsObject:@{@"op": @"control",
                                                                                                                                                                                          @"name": @"networkHeld",
                                                                                                                                                                                          @"id": @12,
                                                                                                                                                                                          @"real": @YES}],
          sent.description);
  [pane show:@{@"op": @"network",
               @"held": @{@"id": @12,
                          @"at": @"request",
                          @"method": @"POST",
                          @"url": @"https://pay.test/v1/charge",
                          @"headers": @[@{@"name": @"Authorization", @"value": @"Bearer t0k"}, @{@"name": @"Content-Type", @"value": @"application/json"}],
                          @"body": @"{\"amount\":5}",
                          @"size": @12,
                          @"until": @0}}];
  MVCheck(@"held: Show Real Values keeps what was typed, and shows what was hidden in it", [headers.string isEqual:@"Authorization: Bearer t0k\nContent-Type: text/plain"] && [body.string isEqual:@"{\"amount\":9}"], headers.string);
  MVCheck(@"held: a value hidden inside an edited line is filled in by its place", [MVKeptEdit(@"a=1&t=•••&b=2", @"a=0&t=•••&b=2", @"a=0&t=s3&b=2") isEqual:@"a=1&t=s3&b=2"] && [MVKeptEdit(@"x •••", @"y •••", @"y z") isEqual:@"x z"], MVKeptEdit(@"a=1&t=•••&b=2", @"a=0&t=•••&b=2", @"a=0&t=s3&b=2"));
  [sent removeAllObjects];
  [window pokeClick:@"networkRelease"];
  MVPump(0.1);
  NSDictionary *let = @{@"op": @"control",
                        @"name": @"networkRelease",
                        @"id": @12,
                        @"method": @"POST",
                        @"url": @"https://pay.test/v1/charge",
                        @"headers": @"Authorization: Bearer t0k\nContent-Type: text/plain",
                        @"body": @"{\"amount\":9}",
                        @"real": @YES};
  MVCheck(@"held: Send Request sends what the editor holds, once", [sent isEqual:@[let]] && !go.enabled, sent.description);
  // while it waits, what another act was answered, a capture's start, is not its answer: it waits on, for its own
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Capture started"}];
  BOOL waitsOn = !go.enabled;
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"That address is not a URL",
               @"id": @12}];
  MVCheck(@"held: refused, what was typed stands, and Send Request is there to send it again", go.enabled && [body.string isEqual:@"{\"amount\":9}"] && [headers.string isEqual:@"Authorization: Bearer t0k\nContent-Type: text/plain"], body.string);
  MVCheck(@"held: while Send Request waits, an answer to another act leaves it waiting, and its own request's refusal still comes to it", waitsOn && go.enabled, [NSString stringWithFormat:@"waits on through another's answer %d, takes a click once refused %d", waitsOn, go.enabled]);
  [pane choose:@"networkReal"];
  [pane show:@{@"op": @"network", @"held": hidden}];
  MVCheck(@"held: real values turned off are hidden again in what was typed, which stays", [headers.string isEqual:@"Authorization: •••\nContent-Type: text/plain"] && [body.string isEqual:@"{\"amount\":9}"], headers.string);
  MVCheck(@"held: real values turned off in the More menu turn its Show Real Values off too", !pane.real && shows.state == NSControlStateValueOff, nil);
  [pane show:@{@"op": @"network",
               @"held": @{@"id": @12, @"at": @"request", @"method": @"POST", @"url": @"https://pay.test/v1/charge", @"headers": @[], @"size": @0, @"until": @0}}];
  NSPopUpButton *fail = (NSPopUpButton *)MVFindNamed(pane, @"networkHeldFail");
  [sent removeAllObjects];
  [fail selectItemAtIndex:3];
  [fail sendAction:fail.action to:fail.target];
  MVCheck(@"held: Fail sends the rule's word for the way chosen", [sent isEqual:@[@{@"op": @"control",
                                                                                    @"name": @"networkRelease",
                                                                                    @"id": @12,
                                                                                    @"fail": @"reset"}]],
          sent.description);
  // answered as the parent answers it, the request held again by the test for what follows
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Failed it",
               @"id": @12}];
  checkLonger(window, pane, sent, editor, held);
  MVLook(window, @"held");
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": @[@{@"id": @12,
                               @"method": @"POST",
                               @"url": @"https://pay.test/v1/charge",
                               @"status": @200,
                               @"ms": @900,
                               @"how": @"held",
                               @"held": @"let go with body changed"}]}];
  MVCheck(@"held: continued, its row says a rule paused it, and its card is a request's again", [pane.rows.firstObject.detail containsString:MVWord(@"Paused by a rule")] && editor.hidden, pane.rows.firstObject.detail);
  checkRepeat(window, pane, sent, editor, body);
}
