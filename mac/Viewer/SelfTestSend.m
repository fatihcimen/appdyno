// The Send panel as a person first sees it: how tall it opens, that what it holds is never cut, which field has the
// keyboard, and what its buttons do with nothing to send.
#import "SelfTestSend.h"
#import "Place.h"
#import "Present.h"
#import "SelfTest.h"
#import "SendPanel.h"
#import "WindowParts.h"
#import "Words.h"

/// The longest form a device asks for: a rich push to a phone, by a token, with why another type cannot go.
static NSDictionary *longest(void) {
  return @{@"op": @"answer",
           @"name": @"push",
           @"app": @"dev.app",
           @"asked": @"",
           @"apps": @[@{@"id": @"dev.app", @"name": @"Shop"}],
           @"types": @[
             @{@"type": @"rich",
               @"route": @"APNs",
               @"fields": @[@"title", @"body", @"image", @"data"],
               @"tokens": @[@"device"],
               @"template": @"{\"aps\":{}}"},
             @{@"type": @"live_activity", @"why": @"simctl takes no push with nothing to see"},
           ]};
}

/// How far a view ends under the panel's own content: more than none is cut.
static double cutUnder(NSView *view) {
  return -NSMinY([view convertRect:view.bounds toView:view.window.contentView]);
}

/// The panel opened 440 points tall with more than half of it empty. It is as tall as what it holds, and grows where a
/// device asks for more: Send stood under its end where a person had made it small.
static void checkHeight(MVWindow *window, NSString *language) {
  NSPanel *panel = window.inspector.send.panel;
  MVPushPane *pane = window.inspector.push;
  double opened = NSHeight(panel.contentView.bounds), top = NSMaxY(panel.frame);
  double foot = -cutUnder([pane valueForKey:@"_form"]);
  [pane show:longest()];
  [panel layoutIfNeeded];
  NSView *send = MVFindControl(panel.contentView, @"pushGo");
  double form = cutUnder(send);
  [panel setContentSize:NSMakeSize(NSWidth(panel.contentView.bounds), 420)];
  [panel layoutIfNeeded];
  double small = cutUnder(send);
  [pane show:@{@"op": @"answer",
               @"name": @"push",
               @"ok": @YES,
               @"text": @"Sent a rich push to dev.app"}];
  [panel layoutIfNeeded];
  double answer = cutUnder([pane valueForKey:@"_answer"]);
  MVCheck([NSString stringWithFormat:@"send: the panel opens as high as its form and 16 points under it (%@)", language], fabs(foot - 16) < 1 && opened < 440, [NSString stringWithFormat:@"%.0f high, %.0f under its form", opened, foot]);
  MVCheck([NSString stringWithFormat:@"send: it grows down to hold the longest push and its answer, made small or not, its top where it was (%@)", language], form < 0 && small < 0 && answer < 0 && fabs(NSMaxY(panel.frame) - top) < 1, [NSString stringWithFormat:@"cut by %.0f, by %.0f made small, its answer by %.0f, top from %.0f to %.0f", form, small, answer, top, NSMaxY(panel.frame)]);
}

/// What a field shows with nothing in it, whole: Turkish was cut in the middle of a word, with nothing to say so.
static void checkWords(MVWindow *window, NSString *language) {
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSTextField *field in @[[window.inspector.links valueForKey:@"_app"], [window.inspector.links valueForKey:@"_field"], [window.inspector.push valueForKey:@"_app"]]) {
    double needs = field.placeholderAttributedString.size.width + 4;
    if (needs > NSWidth(field.bounds)) [cut addObject:[NSString stringWithFormat:@"\"%@\" needs %.0f of %.0f", field.placeholderAttributedString.string, needs, NSWidth(field.bounds)]];
  }
  MVCheck([NSString stringWithFormat:@"send: what an empty field says stands whole in it (%@)", language], !cut.count, [cut componentsJoinedByString:@"; "]);
  NSButton *fresh = [window.inspector.links valueForKey:@"_fresh"];
  NSView *plate = [[window.inspector.links valueForKey:@"_field"] superview];
  double at = NSMinX([fresh convertRect:fresh.bounds toView:nil]) - NSMinX([plate convertRect:plate.bounds toView:nil]);
  MVCheck([NSString stringWithFormat:@"send: the check box stands under its field's start (%@)", language], fabs(at) < 4, @(at).stringValue);
}

/// Link's two fields were named by what stood in them alone, gone once something was typed. Each has its name before it,
/// in the panel's one column, on its line.
static void checkNames(MVWindow *window, NSString *language) {
  MVLinkPane *pane = window.inspector.links;
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  double ends = 0;
  for (NSArray *pair in @[@[@"_field", @"Link"], @[@"_app", @"App"]]) {
    NSView *plate = [[pane valueForKey:pair[0]] superview];
    NSRect at = [plate convertRect:plate.bounds toView:nil];
    NSTextField *name = nil;
    for (NSView *view in plate.superview.subviews)
      if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:MVWord(pair[1])]) name = (NSTextField *)view;
    NSRect words = [name.superview convertRect:[name alignmentRectForFrame:name.frame] toView:nil];
    if (!name || fabs(NSMinX(at) - NSMaxX(words) - 8) > 1 || fabs(NSMidY(at) - NSMidY(words)) > 2 || (ends && fabs(NSMaxX(words) - ends) > 1)) [wrong addObject:[NSString stringWithFormat:@"%@: %@ before %@", pair[1], NSStringFromRect(words), NSStringFromRect(at)]];
    ends = NSMaxX(words);
  }
  MVCheck([NSString stringWithFormat:@"send: Link's fields are named, each name ending 8 points before its field (%@)", language], !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// It is as high as the links kept, up to 440, and past that they scroll; and keeps the height a person drew.
static void checkGrows(MVSendPanel *send, MVLinkPane *pane) {
  NSPanel *panel = send.panel;
  void (^keep)(NSUInteger) = ^(NSUInteger count) {
    NSMutableArray<NSString *> *links = [NSMutableArray array];
    for (NSUInteger i = 0; i < count; i++) [links addObject:[NSString stringWithFormat:@"app://screen/%lu", (unsigned long)i]];
    [pane show:@{@"op": @"answer", @"name": @"openLink", @"recent": links}];
    [panel layoutIfNeeded];
  };
  double (^high)(void) = ^{
    return (double)NSHeight(panel.contentView.bounds);
  };
  [send show:MVPaneLinks focus:NO];
  keep(0);
  double none = high(), top = NSMaxY(panel.frame), under = -cutUnder(MVFindControl(pane, @"openLinkGo"));
  keep(2);
  double two = high();
  keep(40);
  double many = high();
  keep(0);
  double back = high();
  [NSNotificationCenter.defaultCenter postNotificationName:NSWindowDidEndLiveResizeNotification object:panel];
  NSRect drawn = panel.frame;
  drawn.size.height += 200;
  [panel setFrame:drawn display:NO];
  keep(1);
  double kept = high();
  keep(0);
  [NSNotificationCenter.defaultCenter postNotificationName:NSWindowWillCloseNotification object:panel];
  keep(0);
  MVCheck(@"send: the panel grows with the links kept, up to 440 points, comes back as they go, and keeps the height a person drew until it closes", fabs(under - 16) < 1 && two > none + 60 && many == 440 && back == none && fabs(kept - none - 200) < 1 && high() == none && fabs(NSMaxY(panel.frame) - top - 200) < 1, [NSString stringWithFormat:@"%.0f with %.0f under Open, %.0f with two, %.0f with forty, %.0f again, %.0f drawn, %.0f after", none, under, two, many, back, kept, high()]);
}

/// Open was lit with nothing to open, and did nothing.
static void checkOpen(MVLinkPane *pane) {
  NSTextField *field = [pane valueForKey:@"_field"];
  NSButton *open = (NSButton *)MVFindControl(pane, @"openLinkGo");
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  void (^note)(NSString *) = ^(NSString *when) {
    [said addObject:[NSString stringWithFormat:@"%@ %@", when, open.enabled ? @"lit" : @"dimmed"]];
  };
  note(@"empty");
  [pane.window makeFirstResponder:field];
  [field.currentEditor insertText:@"  "];
  note(@"blank");
  [field.currentEditor insertText:@"app://form"];
  note(@"typed");
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"recent": @[],
               @"app": @"dev.app"}];
  note(@"asked");
  [field.currentEditor selectAll:nil];
  [field.currentEditor deleteBackward:nil];
  note(@"emptied");
  [pane show:@{@"op": @"answer",
               @"name": @"openLink",
               @"recent": @[]}];
  note(@"told");
  [pane fill:@"https://example.test/" app:nil];
  note(@"filled");
  NSString *found = [said componentsJoinedByString:@", "];
  MVCheck(@"send: Open is lit with a link to open, and dimmed with none", [found isEqual:@"empty dimmed, blank dimmed, typed lit, asked lit, emptied dimmed, told dimmed, filled lit"], found);
}

/// The plate's edge round a field, in points and its colour, as drawn.
static NSString *edgeOf(NSTextField *field) {
  NSView *plate = field.superview;
  [plate displayIfNeeded];
  __block BOOL focus = NO;
  [plate.effectiveAppearance performAsCurrentDrawingAppearance:^{
    focus = CGColorEqualToColor(plate.layer.borderColor, NSColor.keyboardFocusIndicatorColor.CGColor);
  }];
  return [NSString stringWithFormat:@"%.0f%@", plate.layer.borderWidth, focus ? @" focus" : @""];
}

/// Nothing but a caret showed which field had the keyboard.
static void checkFocus(MVSendPanel *send, MVLinkPane *pane) {
  NSTextField *link = [pane valueForKey:@"_field"], *app = [pane valueForKey:@"_app"];
  NSPanel *panel = send.panel;
  [send show:MVPaneLinks focus:YES];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  void (^note)(NSString *) = ^(NSString *when) {
    [said addObject:[NSString stringWithFormat:@"%@: %@, %@", when, edgeOf(link), edgeOf(app)]];
  };
  note(@"link");
  [panel makeFirstResponder:app];
  note(@"app");
  [panel makeFirstResponder:nil];
  note(@"none");
  [panel makeFirstResponder:link];
  [panel resignKeyWindow];
  note(@"left");
  NSString *found = [said componentsJoinedByString:@"; "];
  MVCheck(@"send: the field with the keyboard has the system's focus colour at its edge, and no other has", [found isEqual:@"link: 2 focus, 1; app: 1, 2 focus; none: 1, 1; left: 1, 1"], found);
}

void MVSweepSend(MVWindow *device, NSWindow *beside, NSString *where) {
  for (NSNumber *pane in @[@(MVPaneLinks), @(MVPanePush)]) {
    [device showPane:pane.integerValue];
    NSPanel *panel = device.inspector.send.panel;
    panel.appearance = beside.appearance;
    MVPump(0.05);
    MVSweepLook(panel, [NSString stringWithFormat:@"%@: send %@", where, pane.integerValue == MVPanePush ? @"Push" : @"Link"]);
  }
  // as a person types in it: the field's edge in the focus colour, and Open lit
  [device.inspector.send show:MVPaneLinks focus:YES];
  [device.inspector.links fill:@"https://example.test/order/42" app:nil];
  MVSweepLook(device.inspector.send.panel, [where stringByAppendingString:@": send Link, typed in"]);
  [device.inspector.links fill:@"" app:nil];
  [device.inspector closeSend];
}

/// AppKit, as it ordered the panel in, set it 16 points over a screen of 768, and it grew down onto that screen.
static void checkKeptOff(void) {
  NSRect screen = NSScreen.mainScreen.frame, far = NSMakeRect(MVOffscreenAt, MVOffscreenAt - 112, 360, 576);
  NSRect over = MVKeptOffFrame(NSMakeRect(NSMinX(screen), NSMaxY(screen) + 16, 360, 464));
  BOOL off = NSEqualRects(over, NSMakeRect(MVOffscreenAt, MVOffscreenAt, 360, 464));
  MVCheck(@"send: a panel kept off every screen is set far from one, and stays where it is far already", off && NSEqualRects(MVKeptOffFrame(far), far), NSStringFromRect(over));
}

void MVCheckSend(void) {
  checkKeptOff();
  for (NSNumber *turkish in @[@NO, @YES]) {
    NSString *language = turkish.boolValue ? @"Turkish" : @"English";
    MVTestTurkish(turkish.boolValue);
    MVWindow *window = MVPushWindow(nil);
    checkHeight(window, language);
    window.inspector.links.onSend = ^(__unused NSDictionary *message) {};
    [window.inspector.send show:MVPaneLinks focus:NO];
    [window.inspector.send.panel layoutIfNeeded];
    checkWords(window, language);
    checkNames(window, language);
    if (turkish.boolValue) continue;
    checkGrows(window.inspector.send, window.inspector.links);
    checkOpen(window.inspector.links);
    checkFocus(window.inspector.send, window.inspector.links);
  }
  MVTestTurkish(NO);
}
