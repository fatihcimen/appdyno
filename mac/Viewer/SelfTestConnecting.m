// A device's window before its first picture, and what it says of the stream: a wheel from the first, and a card with a
// way out once it takes long; the Inspector's name, its device and the stream's state in a line; and the rate named for the mirror's.
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestDesign.h"
#import "WindowParts.h"
#import "Words.h"

static MVWindow *windowOf(NSDictionary *_Nullable status) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"iPhone 17 Pro Max",
                      @"look": @{@"name": @"iPhone 17 Pro Max"}}];
  if (status) [window setStatus:status];
  return window;
}

/// What the card over the device says, its words a line each; nil with no card.
static NSString *_Nullable cardOf(MVWindow *window) {
  NSView *card = [[window valueForKey:@"_overlay"] valueForKey:@"_stateCard"];
  if (!card) return nil;
  NSMutableArray<NSString *> *says = [NSMutableArray array];
  for (NSView *part in ((NSStackView *)card.subviews.firstObject).arrangedSubviews) {
    if (part.hidden) continue;
    if ([part isKindOfClass:NSTextField.class]) [says addObject:((NSTextField *)part).stringValue];
    if ([part isKindOfClass:NSButton.class]) [says addObject:[NSString stringWithFormat:@"[%@]", ((NSButton *)part).title]];
    // a wheel alone says to a screen reader what it waits for, as no words beside it do
    if ([part isKindOfClass:NSProgressIndicator.class]) [says addObject:part.accessibilityLabel.length ? [NSString stringWithFormat:@"(spins: %@)", part.accessibilityLabel] : @"(spins)"];
  }
  return [says componentsJoinedByString:@"\n"];
}

static void checkCard(void) {
  MVTestSlowConnect(0.6);
  MVWindow *window = windowOf(nil);
  NSString *first = cardOf(window);
  [window.nsWindow layoutIfNeeded];
  double wide = NSWidth([[[window valueForKey:@"_overlay"] valueForKey:@"_stateCard"] frame]);
  MVCheck(@"connecting: a window told nothing yet turns a wheel over the device, small, that says what it waits for", [first isEqual:[NSString stringWithFormat:@"(spins: %@)", MVWord(@"Connecting")]] && wide <= 64, [NSString stringWithFormat:@"%@, %.0f wide", first, wide]);
  MVPumpUntil(3, ^BOOL {
    return [cardOf(window) containsString:@"["];
  });
  NSString *slow = cardOf(window);
  NSString *long_ = [NSString stringWithFormat:@"(spins)\n%@\n%@\n[%@]", MVWord(@"Connecting"), MVWord(@"This is taking longer than usual."), MVWord(@"Try Again")];
  MVCheck(@"connecting: one that takes long says so, still under way, and offers to try again", [slow isEqual:long_], slow);
  // another try is the same wait: what it offered stays, and the try's own words stand with it
  [window setStatus:@{@"state": @"reconnecting", @"title": @"Reconnecting", @"fix": @"Try 2"}];
  NSString *again = cardOf(window);
  MVCheck(@"connecting: a try after it keeps the way out", [again containsString:MVWord(@"Reconnecting")] && [again containsString:MVWord(@"Try 2")] && [again containsString:@"["], again);
  __block NSDictionary *sent;
  MVTapEmits(^(NSDictionary *message) { sent = message; });
  [(NSButton *)MVViewNamed(window.nsWindow.contentView.superview, @"tryAgain") performClick:nil];
  MVTapEmits(nil);
  MVCheck(@"connecting: Try Again asks the parent for a new stream", [sent[@"name"] isEqual:@"reconnect"], sent.description);
  [window setStatus:@{@"state": @"live"}];
  // past the long wait Try Again counted from, and after the timer it set, on the main queue as that is: a wait after live
  // counted from the one before says at once that it takes long, and a timer on a host under load fires late
  __block BOOL past = NO;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.8 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    past = YES;
  });
  MVPumpUntil(5, ^BOOL {
    return past;
  });
  NSString *live = cardOf(window);
  [window setStatus:@{@"state": @"connecting", @"title": @"Connecting"}];
  NSString *anew = cardOf(window);
  MVCheck(@"connecting: none over a live picture, and a wait after it counts anew", !live && [anew isEqual:first], [NSString stringWithFormat:@"%@ | %@", live, anew]);
  [window.nsWindow orderOut:nil];
  // the picture's size comes ahead of it, and its bezel stands black till then: the card stays over it, and goes with the
  // first picture drawn, though no word of it came
  window = windowOf(nil);
  [window setPicture:CGSizeMake(1320, 2868)];
  NSString *bezel = cardOf(window);
  CVPixelBufferRef screen = MVDesignScreen(0);
  [window showImage:screen];
  CVPixelBufferRelease(screen);
  MVPumpUntil(1, ^BOOL {
    return cardOf(window) == nil;
  });
  NSString *over = cardOf(window);
  [window.nsWindow orderOut:nil];
  MVTestSlowConnect(0);
  MVCheck(@"connecting: the card it began with stays over an empty bezel, and goes as a picture is drawn", [bezel isEqual:first] && !over, [NSString stringWithFormat:@"%@ | %@", bezel, over]);
}

/// With the Inspector open in a window made small, the device has some 60 points: the card's button was four wide, its
/// words over the picture and cut.
static void checkNarrow(void) {
  MVTestSlowConnect(0.2);
  MVWindow *window = windowOf(@{@"state": @"connecting", @"title": @"Connecting"});
  [window setPicture:CGSizeMake(1344, 2992)];
  [window.nsWindow setContentSize:NSMakeSize(380, 420)];
  MVPump(0.1);
  // opened as nothing opens it in use: a pane asked for makes the window room for both
  [window openInspector:YES];
  [window.inspector showPane:MVPaneDevice];
  MVPumpUntil(3, ^BOOL {
    return MVViewNamed(window.nsWindow.contentView.superview, @"tryAgain") != nil;
  });
  // the Inspector slides open, and the card turns to its short button once it has taken the room
  MVPumpUntil(3, ^BOOL {
    NSView *brief = [[[window valueForKey:@"_overlay"] valueForKey:@"_stateCard"] valueForKey:@"brief"];
    return brief && !brief.hidden;
  });
  MVPump(0.2);
  NSView *card = [[window valueForKey:@"_overlay"] valueForKey:@"_stateCard"];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSUInteger buttons = 0;
  for (NSView *part in ((NSStackView *)card.subviews.firstObject).arrangedSubviews) {
    if (part.hidden) continue;
    NSSize needs = [part isKindOfClass:NSTextField.class] ? NSMakeSize(40, 0) : part.fittingSize;
    if (NSWidth(part.frame) + 1 < needs.width) [wrong addObject:[NSString stringWithFormat:@"%@ %.0f of %.0f", part.identifier ?: part.className, NSWidth(part.frame), needs.width]];
    if (![part isKindOfClass:NSButton.class]) continue;
    buttons++;
    if (![part.accessibilityLabel isEqual:MVWord(@"Try Again")] || ![part.toolTip isEqual:MVWord(@"Try Again")]) [wrong addObject:@"a button with no name"];
  }
  MVCheck(@"connecting: beside an open Inspector in a small window its way out is whole, and goes by its name", buttons == 1 && !wrong.count, [NSString stringWithFormat:@"%lu in a card %.0f wide: %@", buttons, NSWidth(card.frame), [wrong componentsJoinedByString:@"; "]]);
  [window.nsWindow setContentSize:NSMakeSize(900, 700)];
  MVPump(0.2);
  NSString *wide = cardOf(window);
  MVCheck(@"connecting: with the room back its words are", [wide containsString:MVWord(@"This is taking longer than usual.")] && [wide containsString:[NSString stringWithFormat:@"[%@]", MVWord(@"Try Again")]], wide);
  [window.nsWindow orderOut:nil];
  MVTestSlowConnect(0);
}

/// A pane asked for by a key, a measure or a flow, in a window a person made narrow: the window grows and the device keeps
/// its size, where it was crushed to 13 points. A window with room for both stays as it is, and nothing is kept of it.
static void checkPaneWidens(void) {
  MVWindow *window = windowOf(@{@"state": @"live"});
  [window setPicture:CGSizeMake(1344, 2992)];
  [window.nsWindow setContentSize:NSMakeSize(380, 420)];
  [window windowDidEndLiveResize:[NSNotification notificationWithName:NSWindowDidEndLiveResizeNotification object:window.nsWindow]];
  MVPump(0.1);
  double device = NSWidth(window.deviceInWindow);
  [window showPane:MVPaneDevice];
  MVPump(0.2);
  NSRect after = window.deviceInWindow;
  MVCheck(@"inspector: a pane asked for in a narrow window widens it, and the device keeps its size beside the pane", window.inspecting && device > 100 && fabs(NSWidth(after) - device) <= 2 && NSMaxX(after) <= NSMinX(window.inspectorInWindow), [NSString stringWithFormat:@"device %.0f then %@, window %.0f", device, NSStringFromRect(after), NSWidth(window.nsWindow.frame)]);
  [window openInspector:NO];
  [window.nsWindow setContentSize:NSMakeSize(1240, 820)];
  [window windowDidEndLiveResize:[NSNotification notificationWithName:NSWindowDidEndLiveResizeNotification object:window.nsWindow]];
  MVPump(0.1);
  [window showPane:MVPaneLogs];
  MVPump(0.2);
  NSSize now = window.nsWindow.contentView.frame.size;
  MVCheck(@"inspector: and a window with room for both keeps the size a person gave it", window.inspecting && NSEqualSizes(now, NSMakeSize(1240, 820)), NSStringFromSize(now));
  [window.nsWindow orderOut:nil];
}

/// Which device the Inspector reads, and how its stream stands, is the bar's to say, right over it, as that changes.
static void checkHead(void) {
  MVWindow *window = windowOf(@{@"state": @"connecting", @"title": @"Connecting"});
  [window openInspector:YES];
  MVCapsule *capsule = window.bar.capsule;
  NSString *connecting = capsule.words;
  NSView *mark = [capsule valueForKey:@"_mark"];
  NSTextField *words = [capsule valueForKey:@"_words"];
  // each asked for is made anew, and is the same only in a view's look
  BOOL (^in)(NSColor *) = ^BOOL(NSColor *ink) {
    return [MVColorIn(words, words.textColor) isEqual:MVColorIn(words, ink)];
  };
  BOOL quiet = mark.hidden && in(MVQuietColor()) && !in(MVInkColor());
  [window setStatus:@{@"state": @"live"}];
  NSString *live = capsule.words;
  MVCheck(@"connecting: the wheel over the device is the one thing that turns, and the bar says it in quiet words, no mark beside them, till it is live", quiet && !mark.hidden && in(MVInkColor()), [NSString stringWithFormat:@"%@ quiet %d, %@", connecting, quiet, live]);
  MVCheck(@"inspector: the bar over it names its device and how that one's stream stands, as that changes", [window.nsWindow.title isEqual:@"iPhone 17 Pro Max"] && [connecting hasPrefix:MVWord(@"Connecting")] && [live hasPrefix:MVWord(@"Live")], [NSString stringWithFormat:@"%@: %@ | %@", window.nsWindow.title, connecting, live]);
  [window.nsWindow orderOut:nil];
}

void MVCheckConnecting(void) {
  checkCard();
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    checkNarrow();
  }
  MVTestTurkish(NO);
  checkPaneWidens();
  checkHead();
}
