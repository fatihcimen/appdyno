// A request a rule holds, in the Network pane of a window kept behind: its row, its parts asked for once, its editor on
// the card, and what the send and failure actions emit.
#import "NetworkEditor.h"
#import "Place.h"
#import "Present.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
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

NSView *_Nullable MVFindNamed(NSView *view, NSString *name) {
  if ([view.identifier isEqual:name]) return view;
  for (NSView *child in view.subviews) {
    NSView *found = MVFindNamed(child, name);
    if (found) return found;
  }
  return nil;
}

void MVTypeIn(NSTextField *_Nullable field, NSString *words) {
  field.stringValue = words;
  [field.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:field]];
}

static NSTextField *_Nullable headerField(NSView *view, NSUInteger at, NSString *part) {
  return (NSTextField *)MVFindNamed(view, [NSString stringWithFormat:@"networkHeldHeader.%lu.%@", at, part]);
}

NSString *MVHeaderLines(NSView *view) {
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (NSTextField *name; (name = headerField(view, lines.count, @"name"));)
    [lines addObject:[NSString stringWithFormat:@"%@: %@", name.stringValue, headerField(view, lines.count, @"value").stringValue]];
  return [lines componentsJoinedByString:@"\n"];
}

void MVWriteHeaders(NSView *view, NSArray<NSArray<NSString *> *> *rows) {
  NSButton *add = MVFindControl(view, @"networkHeldHeaderAdd");
  while (add && !headerField(view, rows.count - 1, @"name")) [add sendAction:add.action to:add.target];
  for (NSButton *less; (less = (NSButton *)MVFindNamed(view, [NSString stringWithFormat:@"networkHeldHeader.%lu.remove", rows.count]));)
    [less sendAction:less.action to:less.target];
  for (NSUInteger at = 0; at < rows.count; at++) {
    MVTypeIn(headerField(view, at, @"name"), rows[at][0]);
    MVTypeIn(headerField(view, at, @"value"), rows[at][1]);
  }
}

/// What the editor is titled: which side of a request is paused.
static NSString *MVHeldTitle(MVRequestEditor *editor) {
  return ((NSTextField *)MVFindNamed(editor, @"networkHeldTitle")).stringValue;
}

/// More time for a held request: Add 30 s by a real click; its time standing still while a field, clicked, has the
/// keyboard, its holder asked for the seconds typed; and none past the longest a pause is.
static void checkLonger(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent, MVRequestEditor *editor, NSDictionary *entry) {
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

/// Exercise the editor independently of permissions to post mouse events.
static void checkEditorSize(void) {
  MVRequestEditor *editor = [[MVRequestEditor alloc] initWithFrame:NSMakeRect(0, 0, 400, 240)];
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
  NSPopUpButton *method = (NSPopUpButton *)MVFindNamed(editor, @"networkHeldMethod");
  NSTextField *other = (NSTextField *)MVFindNamed(editor, @"networkHeldOtherMethod");
  body.string = @"test";
  body.selectedRange = NSMakeRange(2, 1);
  [editor showHeld:@{@"id": @7,
                     @"at": @"request",
                     @"method": @"GET",
                     @"url": @"https://example.test",
                     @"size": @0}];
  MVCheck(@"held: a refresh leaves the selection in the edited body alone", [body.string isEqual:@"test"] && NSEqualRanges(body.selectedRange, NSMakeRange(2, 1)), NSStringFromRange(body.selectedRange));
  [method selectItemAtIndex:method.numberOfItems - 1];
  [method sendAction:method.action to:method.target];
  MVTypeIn(other, @"G ET");
  [go sendAction:go.action to:go.target];
  BOOL badMethod = [editor.wrong isEqual:MVWord(@"Enter an HTTP method, like GET or POST.")];
  [method selectItemAtIndex:0];
  [method sendAction:method.action to:method.target];
  url.stringValue = @"https://";
  [url sendAction:url.action to:url.target];
  MVCheck(@"held: an invalid method or an incomplete address stops both the button and Return before anything is sent", badMethod && [editor.wrong isEqual:MVWord(@"Enter a full URL, including the host.")] && !sent.count, editor.wrong);
  MVTypeIn(url, @"https://example.test");
  MVWriteHeaders(editor, @[@[@"X-Tag", @"a:b"], @[@"", @""], @[@"Bad Header", @"test"]]);
  [go sendAction:go.action to:go.target];
  NSTextField *bad = (NSTextField *)MVFindNamed(editor, @"networkHeldHeader.2.name");
  BOOL brought = bad && !bad.isHiddenOrHasHiddenAncestor && [editor.wrong isEqual:MVWord(@"Use letters, digits and hyphens in a header's name")];
  MVCheck(@"held: a malformed header is brought into sight, with no value in the warning and no lost body", !sent.count && brought && [bad.stringValue isEqual:@"Bad Header"] && [body.string isEqual:@"test"] && go.enabled, editor.wrong);
  MVWriteHeaders(editor, @[@[@"X-Tag", @"a:b"], @[@"Accept", @"*/*"]]);
  body.string = @"@notes.txt";
  [go sendAction:go.action to:go.target];
  BOOL fileBody = !sent.count && [editor.wrong isEqual:MVWord(@"An edited body cannot start with @. The editor accepts text only.")] && [body.string isEqual:@"@notes.txt"] && go.enabled;
  MVCheck(@"held: an edited body that starts with @ is stopped at the body, as the parent would refuse it", fileBody, editor.wrong);
  body.string = @"test";
  [go sendAction:go.action to:go.target];
  [url sendAction:url.action to:url.target];
  MVCheck(@"held: Return in a field cannot submit again while the first send is pending", sent.count == 1 && !go.enabled && [editor.said isEqual:MVWord(@"Sending…")] && !editor.wrong.length && [sent[0][@"headers"] isEqual:@"X-Tag: a:b\nAccept: */*"], sent.description);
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
  MVCheck(@"held: a status is three decimal digits in range", sent.count == 1 && [editor.wrong isEqual:MVWord(@"Enter an HTTP status from 100 to 599.")] && go.enabled, editor.wrong);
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
  MVRequestEditor *editor = MVFindKind(pane, MVRequestEditor.class);
  NSButton *go = MVFindControl(pane, @"networkRelease");
  if (!editor) {
    MVCheck(@"held: its card has the editor of a held request", NO, nil);
    return;
  }
  MVCheck(@"held: its card says its time left, and lets nothing go before its parts are read", MVStands(editor, pane) && [editor.said hasPrefix:MVFormat(@"The original request will be sent in %@ s.", @[@"25"])] && [go.title isEqual:MVWord(@"Send")] && !go.enabled, editor.said);
  NSDictionary *hidden = @{@"id": @12,
                           @"at": @"request",
                           @"method": @"POST",
                           @"url": @"https://pay.test/v1/charge",
                           @"headers": @[@{@"name": @"Authorization", @"value": @"•••"}, @{@"name": @"Content-Type", @"value": @"application/json"}],
                           @"body": @"{\"amount\":5}",
                           @"size": @12,
                           @"until": @0};
  [pane show:@{@"op": @"network", @"held": hidden}];
  NSTextView *body = (NSTextView *)MVFindNamed(pane, @"networkHeldBody");
  MVCheck(@"held: its headers stand a row each, a hidden one hidden, and its body to edit", [MVHeaderLines(pane) isEqual:@"Authorization: •••\nContent-Type: application/json"] && [body.string isEqual:@"{\"amount\":5}"] && body.editable && go.enabled, MVHeaderLines(pane));
  body.string = @"{\"amount\":9}";
  MVWriteHeaders(pane, @[@[@"Authorization", @"•••"], @[@"Content-Type", @"text/plain"]]);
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
  MVCheck(@"held: a response on the same request asks once and ignores a late request form", [reads isEqual:@[asked]] && !go.enabled && !body.string.length && !MVHeaderLines(pane).length && [MVHeldTitle(editor) isEqual:MVWord(@"Response")], sent.description);
  [pane show:@{@"op": @"network",
               @"held": @{@"id": @12, @"at": @"answer", @"status": @201, @"headers": @[], @"body": @"created", @"size": @7}}];
  MVCheck(@"held: the response is ready only when its own form arrives", go.enabled && [body.string isEqual:@"created"] && [((NSTextField *)MVFindNamed(pane, @"networkHeldStatus")).stringValue isEqual:@"201"], body.string);
  refresh(@"request");
  [pane show:@{@"op": @"network", @"held": hidden}];
  body.string = @"{\"amount\":9}";
  MVWriteHeaders(pane, @[@[@"Authorization", @"•••"], @[@"Content-Type", @"text/plain"]]);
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
                          @"until": @0,
                          @"real": @YES}}];
  MVCheck(@"held: Show Real Values keeps what was typed, and shows what was hidden in it", [MVHeaderLines(pane) isEqual:@"Authorization: Bearer t0k\nContent-Type: text/plain"] && [body.string isEqual:@"{\"amount\":9}"], MVHeaderLines(pane));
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
  MVCheck(@"held: Send sends what the editor holds, once", [sent isEqual:@[let]] && !go.enabled, sent.description);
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
  MVCheck(@"held: refused, what was typed stands, and Send is there to send it again", go.enabled && [body.string isEqual:@"{\"amount\":9}"] && [MVHeaderLines(pane) isEqual:@"Authorization: Bearer t0k\nContent-Type: text/plain"], body.string);
  MVCheck(@"held: while Send waits, an answer to another act leaves it waiting, and its own request's refusal still comes to it", waitsOn && go.enabled, [NSString stringWithFormat:@"waits on through another's answer %d, takes a click once refused %d", waitsOn, go.enabled]);
  [pane choose:@"networkReal"];
  [pane show:@{@"op": @"network", @"held": hidden}];
  MVCheck(@"held: real values turned off are hidden again in what was typed, which stays", [MVHeaderLines(pane) isEqual:@"Authorization: •••\nContent-Type: text/plain"] && [body.string isEqual:@"{\"amount\":9}"], MVHeaderLines(pane));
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
  MVCheckNetworkRepeat(window, pane, sent, editor);
}
