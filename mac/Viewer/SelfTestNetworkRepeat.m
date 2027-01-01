// A request sent again from this Mac, in the Network pane of a window kept behind: as it was, and through its card's editor.
#import "NetworkEditor.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "WindowParts.h"
#import "Words.h"

/// Real values turned on with the editor open: the refusal of a hidden value sends a person to that switch, which stood
/// nowhere in it, and turned on in the More menu it had every later try refused.
static void checkRepeatReal(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent, NSTextView *body) {
  NSButton *shows = MVFindControl(pane, @"networkHeldReal"), *again = MVFindControl(pane, @"networkRepeatSend");
  MVCheck(@"repeat: its editor has Show Real Values in sight, off", MVStands(shows, pane) && shows.state == NSControlStateValueOff, shows.title);
  NSDictionary *asked = @{@"op": @"control",
                          @"name": @"networkRepeatForm",
                          @"id": @20,
                          @"real": @YES};
  NSDictionary *refused = @{@"op": @"answer",
                            @"name": @"network",
                            @"ok": @NO,
                            @"text": @"Hidden values cannot be sent. Turn on Show Real Values to edit them.",
                            @"id": @20};
  body.string = @"{\"n\":3}";
  [sent removeAllObjects];
  [shows performClick:nil];
  MVPump(0.1);
  MVCheck(@"repeat: its Show Real Values asks for its parts again, as they were sent", pane.real && shows.state == NSControlStateValueOn && [sent containsObject:asked], sent.description);
  // before they come the editor still holds them hidden, and says so of what it sends
  [sent removeAllObjects];
  [again performClick:nil];
  MVPump(0.1);
  BOOL hidden = sent.count == 1 && [sent[0][@"headers"] isEqual:@"Authorization: •••"] && !sent[0][@"real"];
  [pane show:refused];
  NSMutableDictionary *form = [@{@"id": @20,
                                 @"at": @"request",
                                 @"method": @"POST",
                                 @"url": @"https://shop.test/v1/order",
                                 @"headers": @[@{@"name": @"Authorization", @"value": @"Bearer t0k"}],
                                 @"body": @"{\"n\":1}",
                                 @"size": @7,
                                 @"until": @0,
                                 @"real": @YES} mutableCopy];
  [pane show:@{@"op": @"network", @"repeat": form.copy}];
  MVCheck(@"repeat: they come into what was typed, which stays", [MVHeaderLines(pane) isEqual:@"Authorization: Bearer t0k"] && [body.string isEqual:@"{\"n\":3}"], MVHeaderLines(pane));
  [sent removeAllObjects];
  [again performClick:nil];
  MVPump(0.1);
  BOOL real = sent.count == 1 && [sent[0][@"headers"] isEqual:@"Authorization: Bearer t0k"] && [sent[0][@"real"] isEqual:@YES];
  MVCheck(@"repeat: Send says how the values it was edited from were shown, hidden or real, whatever the switch says since", hidden && real, sent.description);
  [pane show:refused];
  [shows performClick:nil];
  form[@"headers"] = @[@{@"name": @"Authorization", @"value": @"•••"}];
  form[@"real"] = nil;
  [pane show:@{@"op": @"network", @"repeat": form.copy}];
  MVCheck(@"repeat: turned off, they are hidden again in what was typed", !pane.real && [MVHeaderLines(pane) isEqual:@"Authorization: •••"] && [body.string isEqual:@"{\"n\":3}"], MVHeaderLines(pane));
}

/// The row of what sends it, in the longer language, on a card at its narrowest: a request sent again, one paused and an
/// answer paused each have the switch and their buttons whole.
static void checkRowsNarrow(void) {
  MVTestTurkish(YES);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  NSInteger stands = 0;
  for (NSString *at in @[@"repeat", @"request", @"answer"]) {
    // a card of 400 pt, less its insets
    MVRequestEditor *editor = [[MVRequestEditor alloc] initWithFrame:NSMakeRect(0, 0, 372, 420)];
    BOOL repeats = [at isEqual:@"repeat"];
    [editor showEntry:repeats ? @{@"id": @"20"} : @{@"id": @"20",
                                                    @"holding": @{@"at": at, @"until": @0}}];
    NSDictionary *form = @{@"id": @20,
                           @"at": repeats ? @"request" : at,
                           @"method": @"POST",
                           @"url": @"https://shop.test/v1/order",
                           @"status": @201,
                           @"headers": @[@{@"name": @"Authorization", @"value": @"•••"}],
                           @"size": @0};
    if (repeats) [editor showRepeat:form];
    else [editor showHeld:form];
    [editor layoutSubtreeIfNeeded];
    for (NSString *name in @[@"networkHeldReal", @"networkRepeatSend", @"networkRepeatCancel", @"networkRelease", @"networkHeldFail"]) {
      NSButton *button = (NSButton *)MVFindNamed(editor, name);
      if (!button || button.hidden) continue;
      stands++;
      if (!MVStands(button, editor) || NSWidth(button.frame) < button.intrinsicContentSize.width - 0.5) [cut addObject:[NSString stringWithFormat:@"%@ %@ %@, of %.0f", at, button.title, NSStringFromRect([button convertRect:button.bounds toView:editor]), button.intrinsicContentSize.width]];
    }
  }
  MVTestTurkish(NO);
  MVCheck(@"editor: on the narrowest card its switch and its buttons stand whole in Turkish", !cut.count && stands == 9, [NSString stringWithFormat:@"%ld stand; %@", stands, [cut componentsJoinedByString:@"; "]]);
}

/// Esc closes the editor as Cancel does, from a line of it, a box of it or a button; a paused request's stays, as it has
/// nothing to cancel, and what is typed in it with it.
static void checkEscape(void) {
  NSDictionary *form = @{@"id": @20,
                         @"at": @"request",
                         @"method": @"POST",
                         @"url": @"https://shop.test/v1/order",
                         @"headers": @[@{@"name": @"Accept", @"value": @"*/*"}],
                         @"body": @"{}",
                         @"size": @2};
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *at in @[@"repeat", @"paused"])
    for (NSString *name in @[@"networkHeldUrl", @"networkHeldBody", @"networkHeldHeader.0.name"]) {
      NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 500, 500) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
      window.releasedWhenClosed = NO;
      MVRequestEditor *editor = [[MVRequestEditor alloc] initWithFrame:NSMakeRect(0, 0, 500, 500)];
      [window.contentView addSubview:editor];
      __block NSInteger cancelled = 0, others = 0;
      editor.onSend = ^(NSDictionary *control) {
        if (control.count) others++;
        else cancelled++;
      };
      BOOL repeats = [at isEqual:@"repeat"];
      [editor showEntry:repeats ? @{@"id": @"20"} : @{@"id": @"20",
                                                      @"holding": @{@"at": @"request", @"until": @0}}];
      if (repeats) [editor showRepeat:form];
      else [editor showHeld:form];
      if ([name hasPrefix:@"networkHeldHeader"]) [MVFindControl(editor, @"networkFormHeaders") performClick:nil];
      [editor layoutSubtreeIfNeeded];
      [window makeFirstResponder:MVFindNamed(editor, name)];
      NSEvent *escape = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil characters:@"\x1b" charactersIgnoringModifiers:@"\x1b" isARepeat:NO keyCode:53];
      [window sendEvent:escape];
      if (cancelled != (repeats ? 1 : 0) || others) [wrong addObject:[NSString stringWithFormat:@"%@ in %@: %ld, %ld", at, name, cancelled, others]];
    }
  MVCheck(@"repeat: Esc cancels it once wherever the keyboard is in it, and leaves a paused request's editor", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// A request sent again from this Mac: Repeat as it was, and Edit and Repeat through the card's editor, which waits for
/// the answer, stands as typed where refused and closes where sent.
/// The same from a request's own window, whose card sent nothing.
static void checkRepeatApart(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane openRequest:@"20"];
  NSWindow *own = pane.requestWindows[@"20"];
  [pane show:@{@"op": @"network",
               @"repeat": @{@"id": @20,
                            @"at": @"request",
                            @"method": @"POST",
                            @"url": @"https://shop.test/v1/order",
                            @"headers": @[],
                            @"body": @"{\"n\":3}",
                            @"size": @7,
                            @"until": @0}}];
  MVPump(0.05);
  [sent removeAllObjects];
  [MVFindControl(own.contentView, @"networkRepeatSend") performClick:nil];
  MVCheck(@"repeat: Send in a request's own window sends what its editor holds", sent.count == 1 && [sent[0][@"name"] isEqual:@"networkRepeat"] && [sent[0][@"body"] isEqual:@"{\"n\":3}"], sent.description);
  [own close];
  MVPump(0.05);
  // the card beside the list goes back to the request too
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Sent again from this Mac",
               @"id": @20}];
}

void MVCheckNetworkRepeat(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent, MVRequestEditor *editor) {
  NSTextView *body = (NSTextView *)MVFindNamed(pane, @"networkHeldBody");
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
  [pane choose:@"networkRepeatSome"];
  __block NSButton *go = nil;
  MVPumpUntil(2, ^BOOL {
    for (NSWindow *window in NSApp.windows)
      if (!go && window.isVisible) go = (NSButton *)MVFindNamed(window.contentView, @"networkRunsGo");
    return go != nil;
  });
  MVCheck(@"repeat: Repeat Several Times asks how often before anything is sent", go && !sent.count, sent.description);
  [go performClick:nil];
  MVCheck(@"repeat: several times goes by its own control", [sent containsObject:@{@"op": @"control",
                                                                                   @"name": @"networkRepeatMany",
                                                                                   @"id": @20,
                                                                                   @"times": @10,
                                                                                   @"atOnce": @1}],
          sent.description);
  [go.window cancelOperation:nil];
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
                            @"headers": @[@{@"name": @"Authorization", @"value": @"•••"}],
                            @"body": @"{\"n\":1}",
                            @"size": @7,
                            @"until": @0}}];
  MVCheck(@"repeat: its editor opens on its parts, to send again", MVStands(editor, pane) && [editor.said isEqual:MVWord(@"This Mac sends it, so its session and cookies may not be the device's.")], editor.said);
  NSTextField *address = (NSTextField *)MVFindNamed(editor, @"networkHeldUrl");
  id first = editor.window.firstResponder;
  MVCheck(@"repeat: the keyboard is in its address as it opens", first == address || ([first isKindOfClass:NSTextView.class] && [first delegate] == (id)address), [first description]);
  MVLook(window, @"repeat");
  checkRepeatReal(pane, sent, body);
  checkRowsNarrow();
  checkEscape();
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
  MVCheck(@"repeat: Send sends what the editor holds and waits: refused, it stands as typed to send again; sent, the card is the request's again", waits && kept && editor.hidden, sent.description);
  checkRepeatApart(pane, sent);
  MVCheck(@"repeat: while Send waits, an answer to another act leaves its editor waiting; its own request's answer closes it", waitsOn, nil);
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
