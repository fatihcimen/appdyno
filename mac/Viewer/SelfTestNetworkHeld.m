// A request a rule holds, in the Network pane of a window kept behind: its row, its parts asked for once, its editor on
// the card, and what Continue and Fail send.
#import "NetworkHeld.h"
#import "Place.h"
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

void MVCheckNetworkHeld(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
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
  MVCheck(@"held: its row stands still with a pause mark, and says it is paused", [row.symbol isEqual:@"pause.circle.fill"] && !row.spins && [row.detail isEqual:MVWord(@"Paused before it goes")], row.detail);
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
  MVPokeListRow(list, @"POST /v1/charge");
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
  MVCheck(@"held: its card says its time left, and lets nothing go before its parts are read", MVStands(editor, pane) && [editor.said hasPrefix:MVFormat(@"Its request is paused. It continues as it was in %@ s.", @[@"25"])] && !go.enabled, editor.said);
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
  MVCheck(@"held: Continue sends what the editor holds, once", [sent isEqual:@[let]] && !go.enabled, sent.description);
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
  // a request sent again from this Mac: Repeat as it was, and Edit and Repeat through the card's editor
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": @[@{@"id": @20,
                               @"method": @"POST",
                               @"url": @"https://shop.test/v1/order",
                               @"status": @201,
                               @"ms": @40}]}];
  MVPokeListRow(list, @"POST /v1/order");
  MVPump(0.1);
  [sent removeAllObjects];
  [window pokeClick:@"networkRepeat"];
  MVPump(0.1);
  MVCheck(@"repeat: Repeat on its card asks for the request sent again as it was", [sent containsObject:@{@"op": @"control",
                                                                                                          @"name": @"networkRepeat",
                                                                                                          @"id": @20}],
          sent.description);
  [sent removeAllObjects];
  [window pokeClick:@"networkEditRepeat"];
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
  MVCheck(@"repeat: its editor opens on its parts, to send again", MVStands(editor, pane) && [editor.said isEqual:MVWord(@"Edit it, then send it again from this Mac.")], editor.said);
  MVCheck(@"repeat: its editor has no Show Real Values, which would not ask for its parts again", MVFindControl(pane, @"networkHeldReal").isHiddenOrHasHiddenAncestor, nil);
  [sent removeAllObjects];
  [window pokeClick:@"networkRepeatSend"];
  MVPump(0.1);
  MVCheck(@"repeat: Send Again sends what the editor holds, and the card is the request's again", sent.count == 1 && [sent[0][@"name"] isEqual:@"networkRepeat"] && [sent[0][@"body"] isEqual:@"{\"n\":1}"] && editor.hidden, sent.description);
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
