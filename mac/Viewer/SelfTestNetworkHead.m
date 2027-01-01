// The head of a request's card in the Network window, checked in a window kept behind: how it says a request ended, what
// it is called by and its reason, what is done with it by a button, and where each stands as the card narrows and lowers.
#import "Choices.h"
#import "NetworkCard.h"
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Window.h"
#import "Words.h"

static NSString *const kAt = @"2026-12-19T16:00:15.812Z";

static NSDictionary *asked(NSInteger number, NSString *method, NSDictionary *more) {
  NSMutableDictionary *all = [@{@"id": @(number),
                                @"method": method,
                                @"url": @"https://api.example.test/v2/orders/81?expand=items,address&locale=en-GB",
                                @"at": kAt,
                                @"status": @200,
                                @"ms": @212,
                                @"bytes": @1430} mutableCopy];
  [all addEntriesFromDictionary:more];
  return all;
}

static NSTextField *fieldOf(MVNetworkHead *head, NSString *name) {
  return (NSTextField *)MVViewNamed(head, name);
}

static NSString *plain(NSString *text) {
  return [text stringByReplacingOccurrencesOfString:@"\u00A0" withString:@" "];
}

/// How a head says each way a request ends: its chip, `*` where it has a ground, its facts and its reason.
static NSString *saidOf(MVNetworkHead *head, NSDictionary *entry) {
  [head showEntry:entry];
  BOOL grounded = !MVViewNamed(head, @"networkChip").hidden;
  NSTextField *why = fieldOf(head, @"networkWhy");
  return plain([NSString stringWithFormat:@"%@%@ | %@%@", grounded ? @"*" : @"", fieldOf(head, @"networkStatus").stringValue, fieldOf(head, @"networkFacts").stringValue, why.hidden ? @"" : [@" | " stringByAppendingString:why.stringValue]]);
}

static void checkEnds(void) {
  MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 600, 120)];
  NSString *lost = @"The network connection was lost.";
  NSArray<NSArray *> *ends = @[
    @[asked(1, @"GET", @{}), @"200 OK | 212 ms · 1.4 KB · @"],
    @[asked(2, @"POST", @{@"status": @404}), @"*404 Not Found | 212 ms · 1.4 KB · @"],
    @[asked(3, @"GET", @{@"error": lost,
                         @"code": @-1005}),
      @"*200 OK · Cut off | Connection lost · 212 ms · 1.4 KB · @ | The network connection was lost."],
    // by a rule's doing, beside a rule's, by the app's own, and a socket that closed as it should
    @[asked(10, @"GET", @{@"error": lost, @"how": @"failed"}), @"*200 OK · Cut off | Failed by a rule · 212 ms · 1.4 KB · @ | The network connection was lost."],
    @[asked(11, @"GET", @{@"error": lost,
                          @"code": @-1005,
                          @"how": @"changed"}),
      @"*200 OK · Cut off | Changed by a rule · Connection lost · 212 ms · 1.4 KB · @ | The network connection was lost."],
    @[asked(12, @"GET", @{@"error": @"cancelled",
                          @"code": @-999}),
      @"200 OK | Cancelled · 212 ms · 1.4 KB · @ | cancelled"],
    @[asked(13, @"GET", @{@"status": @101,
                          @"kind": @"ws"}),
      @"101 Switching Protocols | 212 ms · 1.4 KB · @"],
    @[asked(4, @"GET", @{@"status": @0,
                         @"bytes": @0,
                         @"error": @"socket hang up"}),
      @"*Failed | 212 ms · @ | socket hang up"],
    @[asked(5, @"POST", @{@"status": @503,
                          @"how": @"mocked"}),
      @"*503 Service Unavailable | Answered by a rule · 212 ms · 1.4 KB · @"],
    @[asked(6, @"GET", @{@"how": @"changed", @"unset": @"its body has no data.title"}), @"200 OK | Changed by a rule · 212 ms · 1.4 KB · @ | Not set: its body has no data.title"],
    @[asked(7, @"POST", @{@"graphqlErrors": @YES}), @"200 OK | GraphQL errors · 212 ms · 1.4 KB · @"],
    @[asked(8, @"GET", @{@"status": @0,
                         @"ms": @0,
                         @"bytes": @0,
                         @"holding": @{@"at": @"request"}}),
      @"*Request paused | @"],
    // a file may say nothing of when
    @[asked(9, @"GET", @{@"at": @""}), @"200 OK | 212 ms · 1.4 KB"],
  ];
  // when it was sent, by this Mac's clock, to the second
  NSString *when = [MVNetworkClock(kAt, YES) substringToIndex:8];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray *one in ends) {
    NSString *said = saidOf(head, one[0]);
    if (![said isEqual:[one[1] stringByReplacingOccurrencesOfString:@"@" withString:when]]) [wrong addObject:said];
  }
  MVCheck(@"head: a failure, a pause and a mock stand in a chip, a good status that then broke too and says so, what went well plain, each with its words, how long it took, how large it was and when, and why it failed whole", !wrong.count, [wrong componentsJoinedByString:@" / "]);
}

/// What a card is called by: its method and its path, the loudest words on it, on two lines at most and cut in the
/// middle; its host quiet under them; and all of its address under the pointer.
static void checkTitle(void) {
  MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 420, 10)];
  NSTextField *title = fieldOf(head, @"networkTitle"), *host = fieldOf(head, @"networkHost"), *status = fieldOf(head, @"networkStatus");
  void (^show)(NSDictionary *, double, double) = ^(NSDictionary *entry, double wide, double tall) {
    [head showEntry:entry];
    [head setFrameSize:NSMakeSize(wide, [head highIn:NSMakeSize(wide, tall)])];
    [head layoutSubtreeIfNeeded];
  };
  show(asked(1, @"GET", @{}), 420, 700);
  NSString *url = asked(1, @"GET", @{})[@"url"];
  BOOL named = [title.stringValue isEqual:@"GET /v2/orders/81"] && [host.stringValue isEqual:@"api.example.test"] && title.selectable;
  BOOL loud = title.font.pointSize == 15 && title.font.pointSize > status.font.pointSize && [host.textColor isEqual:MVQuietColor()] && NSMinY(host.frame) >= NSMaxY(title.frame) - 3;
  MVCheck(@"head: a request is called by its method and its path, its host quiet under it, and its whole address is under the pointer", named && loud && [title.toolTip hasSuffix:url] && [host.toolTip hasSuffix:url] && [title.accessibilityLabel isEqual:url], [NSString stringWithFormat:@"%@ | %@ | %.0f pt | %@ | %@", title.stringValue, host.stringValue, title.font.pointSize, title.toolTip, title.accessibilityLabel]);
  NSString *path = [[@"/v2/first" stringByPaddingToLength:300 withString:@"/4f7d91aa" startingAtIndex:0] stringByAppendingString:@"/last-of-it"];
  NSDictionary *far = asked(2, @"DELETE", @{@"url": [NSString stringWithFormat:@"https://api.example.test:8443%@?q=1", path]});
  show(far, 420, 700);
  double line = MVLineHeight(title.font), two = NSHeight(title.frame);
  NSString *cut = title.stringValue;
  show(far, 420, 240);
  double one = NSHeight(title.frame);
  NSString *low = title.stringValue;
  BOOL (^sound)(NSString *) = ^BOOL(NSString *said) {
    return [said hasPrefix:@"DELETE /v2/fi"] && [said hasSuffix:@"last-of-it"] && [said componentsSeparatedByString:@"…"].count == 2;
  };
  MVCheck(@"head: a long path stands on two lines at most, on one in a low card, and loses its middle", sound(cut) && two > line * 1.5 && two <= line * 2 + 4 && sound(low) && low.length < cut.length && one <= MVLineHeight(title.font) + 4 && [head.said containsString:path] && [host.stringValue isEqual:@"api.example.test:8443"], [NSString stringWithFormat:@"%@, %.0f high of lines of %.0f | %@, %.0f | %@", cut, two, line, low, one, host.stringValue]);
  // broken between its parts, where that takes no more lines than anywhere: a part longer than a line breaks where it must
  NSString * (^lines)(NSString *) = ^NSString *(NSString *way) {
    show(asked(5, @"GET", @{@"url": [@"https://api.example.test" stringByAppendingString:way]}), 420, 700);
    NSTextStorage *text = [[NSTextStorage alloc] initWithAttributedString:title.attributedStringValue];
    NSLayoutManager *lays = [NSLayoutManager new];
    NSTextContainer *room = [[NSTextContainer alloc] initWithSize:NSMakeSize(NSWidth(title.frame), 1000)];
    room.lineFragmentPadding = 2;
    [lays addTextContainer:room];
    [text addLayoutManager:lays];
    NSMutableArray<NSString *> *said = [NSMutableArray array];
    [lays enumerateLineFragmentsForGlyphRange:[lays glyphRangeForTextContainer:room]
                                   usingBlock:^(__unused NSRect box, __unused NSRect used, __unused NSTextContainer *in, NSRange glyphs, __unused BOOL *stop) {
                                     [said addObject:[text.string substringWithRange:[lays characterRangeForGlyphRange:glyphs actualGlyphRange:NULL]]];
                                   }];
    return [said componentsJoinedByString:@"⏎"];
  };
  NSString *parts = lines(@"/v2/customers/current/subscriptions/monthly/invoices/latest"), *solid = lines([@"/v2/" stringByPaddingToLength:80 withString:@"abcdefghij" startingAtIndex:0]);
  MVCheck(@"head: a path of two lines is broken after a part of it, and one with no part to break at fills its first line", [parts containsString:@"/⏎"] && solid.length && ![solid hasPrefix:@"GET ⏎"] && ![solid hasPrefix:@"GET /v2/⏎"], [NSString stringWithFormat:@"%@ | %@", parts, solid]);
  // wide again, all of it that has the room
  show(far, 2600, 700);
  BOOL whole = [title.stringValue isEqual:[@"DELETE " stringByAppendingString:path]];
  // what passed unread is called by its host, which is not said again
  show(@{@"id": @3,
         @"method": @"CONNECT",
         @"url": @"https://far.example.test",
         @"how": @"passed"},
       420, 700);
  MVCheck(@"head: with the room for it a path is whole, and a connection called by its host has it once", whole && [title.stringValue hasPrefix:@"far.example.test"] && host.hidden, [NSString stringWithFormat:@"%d | %@ | %d", whole, title.stringValue, host.hidden]);
}

/// The deeds by a button each: words where there is room and marks where there is not, each named; dim, with why.
static void checkDeeds(void) {
  MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 600, 200)];
  NSMutableArray<NSString *> *did = [NSMutableArray array];
  head.onDeed = ^(NSString *name) {
    [did addObject:name];
  };
  [head showEntry:asked(1, @"GET", @{})];
  NSButton *repeat = MVFindControl(head, @"networkRepeat"), *mock = MVFindControl(head, @"networkMockFrom"), *more = MVFindControl(head, @"networkActions");
  NSArray<NSView *> *all = [repeat.superview.subviews sortedArrayUsingComparator:^NSComparisonResult(NSView *a, NSView *b) {
    return [@(NSMinX(a.frame)) compare:@(NSMinX(b.frame))];
  }];
  NSString * (^words)(CGFloat) = ^(CGFloat wide) {
    [head setFrameSize:NSMakeSize(wide, [head highIn:NSMakeSize(wide, 600)])];
    [head layoutSubtreeIfNeeded];
    return [[(NSArray *)all valueForKey:@"shownWords"] componentsJoinedByString:@"|"];
  };
  NSArray<NSString *> *names = @[@"Repeat", @"Answer It Yourself…", @"Pin", @"Copy Request"];
  // from the width that has them all, each a point narrower: what goes is the last word there is, and only for room
  NSString *wide = words(600), *off = nil;
  NSUInteger most = names.count;
  // in the card as it first stands beside the list, what a request is most opened for has its words
  NSString *first3 = words(440);
  double all5 = 0;
  NSMutableIndexSet *seen = [NSMutableIndexSet indexSet];
  for (CGFloat at = 600; at >= 200 && !off; at -= 4) {
    NSArray<NSString *> *said = [words(at) componentsSeparatedByString:@"|"];
    NSUInteger shown = [said indexOfObject:@""];
    if (shown == NSNotFound) shown = said.count;
    [seen addIndex:shown];
    if (shown == names.count) all5 = at;
    BOOL first = [[said subarrayWithRange:NSMakeRange(0, shown)] isEqual:[names subarrayWithRange:NSMakeRange(0, shown)]];
    if (!first || shown > most || NSMaxX(all.lastObject.frame) > at) off = [NSString stringWithFormat:@"at %.0f: %@, to %.0f", at, said, NSMaxX(all.lastObject.frame)];
    most = shown;
  }
  MVCheck(@"head: Repeat, Answer It Yourself, Pin and Copy Request have the words there is room for, and lose them from the last, More is a mark, and each has its name", [wide isEqual:[[names componentsJoinedByString:@"|"] stringByAppendingString:@"|"]] && !off && seen.count == names.count + 1 && [first3 hasPrefix:@"Repeat|Answer It Yourself…|Pin|"] && all5 <= 520 && [repeat.toolTip isEqual:@"Repeat"] && [mock.toolTip isEqual:@"Answer It Yourself…"] && [mock.accessibilityLabel isEqual:@"Answer It Yourself…"] && [more.accessibilityLabel isEqual:@"More"] && [more.toolTip isEqual:@"More"], [NSString stringWithFormat:@"%@ | %@ | %@ | all of them from %.0f | %@ %@", wide, off, seen, all5, repeat.toolTip, mock.toolTip]);
  [repeat performClick:nil];
  head.whyOff = ^NSString *(NSString *name) {
    return [name isEqual:@"networkMockFrom"] ? @"Requires an active capture" : nil;
  };
  [mock performClick:nil];
  [repeat performClick:nil];
  MVCheck(@"head: one that cannot work now is dim, says why and does nothing, and the others work", [did isEqual:@[@"networkRepeat", @"networkRepeat"]] && !mock.enabled && repeat.enabled && [mock.toolTip isEqual:MVWord(@"Requires an active capture")], [NSString stringWithFormat:@"%@ | %@", did, mock.toolTip]);
}

/// Of a file read alone, what needs a capture is no button of the row, which begins with what works: More has it, dim.
static void checkOfFile(void) {
  MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 600, 200)];
  __block BOOL file = YES;
  head.whyOff = ^NSString *(NSString *name) {
    return !file ? nil : [name isEqual:@"networkRepeat"] ? kHarOnly
                     : [name isEqual:@"networkMockFrom"] ? kHarNoRule
                                                         : nil;
  };
  NSString * (^row)(void) = ^NSString * {
    [head showEntry:asked(1, @"GET", @{})];
    [head setFrameSize:NSMakeSize(600, [head highIn:NSMakeSize(600, 600)])];
    [head layoutSubtreeIfNeeded];
    NSView *deeds = MVFindControl(head, @"networkActions").superview;
    NSMutableArray<NSString *> *said = [NSMutableArray array];
    double end = 0;
    for (NSView *part in deeds.subviews) {
      if (part.hidden) continue;
      [said addObject:[NSString stringWithFormat:@"%@%@", NSMinX(part.frame) - end <= 6 ? @"" : @"far ", [(id<MVShowsWords>)part shownWords]]];
      end = NSMaxX(part.frame);
    }
    return [said componentsJoinedByString:@"|"];
  };
  NSString *ofFile = row();
  file = NO;
  NSString *live = row();
  MVCheck(@"head: a file's request begins with what works on it, and a capture's has every button again", [ofFile isEqual:@"Pin|Copy Request|"] && [live isEqual:@"Repeat|Answer It Yourself…|Pin|Copy Request|"], [NSString stringWithFormat:@"%@ | %@", ofFile, live]);
}

/// Copy opens the copies there are, by their names, each taken as More takes it.
static void checkCopies(void) {
  MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 600, 200)];
  NSMutableArray<NSString *> *did = [NSMutableArray array];
  head.onDeed = ^(NSString *name) {
    [did addObject:name];
  };
  head.whyOff = ^NSString *(NSString *name) {
    return [name isEqual:@"networkFetch"] ? @"Requires an active capture" : nil;
  };
  [head showEntry:asked(1, @"GET", @{})];
  NSPopUpButton *copy = (NSPopUpButton *)MVFindControl(head, @"networkCopies");
  NSString * (^titles)(void) = ^{
    [copy.menu update];
    return [[copy.itemTitles subarrayWithRange:NSMakeRange(MIN(1, copy.itemTitles.count), copy.itemTitles.count - MIN(1, copy.itemTitles.count))] componentsJoinedByString:@"|"];
  };
  NSString *plainly = titles();
  BOOL off = [copy itemWithTitle:@"Copy as cURL"].enabled && ![copy itemWithTitle:@"Copy as fetch"].enabled;
  if (copy.numberOfItems > 2) [copy.menu performActionForItemAtIndex:2];
  head.real = YES;
  NSString *real = titles();
  MVCheck(@"head: Copy has the address and the other copies there are, each named and off as in More, and a press copies", [plainly isEqual:@"Copy Address|Copy as cURL|Copy as fetch|Copy as URLSession|Copy as Kotlin|Copy as Python"] && off && [did isEqual:@[@"networkCurl"]] && [real hasPrefix:@"Copy Address|Copy as cURL with Real Values|"] && [copy.accessibilityLabel isEqual:@"Copy Request"], [NSString stringWithFormat:@"%@ | %d | %@ | %@ | %@", plainly, off, did, real, copy.accessibilityLabel]);
}

/// How dark a control is drawn at a place clear of its marks, as the pointer comes over it and as it leaves.
static NSString *pointedAt(NSControl *control) {
  double (^ground)(void) = ^{
    [control displayIfNeeded];
    NSBitmapImageRep *drawn = [control bitmapImageRepForCachingDisplayInRect:control.bounds];
    [control cacheDisplayInRect:control.bounds toBitmapImageRep:drawn];
    return [[drawn colorAtX:3 * drawn.pixelsWide / (NSInteger)MAX(NSWidth(control.bounds), 1) y:drawn.pixelsHigh / 2] alphaComponent];
  };
  NSEvent * (^crosses)(NSEventType) = ^(NSEventType type) {
    return [NSEvent enterExitEventWithType:type location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:0 context:nil eventNumber:0 trackingNumber:0 userData:NULL];
  };
  double before = ground();
  for (NSTrackingArea *area in control.trackingAreas) [(NSResponder *)area.owner mouseEntered:crosses(NSEventTypeMouseEntered)];
  double over = ground();
  for (NSTrackingArea *area in control.trackingAreas) [(NSResponder *)area.owner mouseExited:crosses(NSEventTypeMouseExited)];
  return [NSString stringWithFormat:@"%d%d", over > before + 0.02, fabs(ground() - before) < 0.01];
}

/// Each button of the head answers the pointer, a menu as a button does, and one that cannot work now does not.
static void checkPointer(void) {
  MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 600, 200)];
  __block NSString *why = nil;
  head.whyOff = ^NSString *(__unused NSString *name) {
    return why;
  };
  [head showEntry:asked(1, @"GET", @{})];
  [head layoutSubtreeIfNeeded];
  NSMutableArray<NSString *> *answers = [NSMutableArray array];
  for (NSString *off in @[@"", @"Requires an active capture"]) {
    why = off.length ? off : nil;
    [head showEntry:asked(1, @"GET", @{})];
    for (NSString *name in @[@"networkRepeat", @"networkPin", @"networkCopies", @"networkActions"]) [answers addObject:pointedAt(MVFindControl(head, name))];
  }
  NSString *said = [answers componentsJoinedByString:@" "];
  MVCheck(@"head: its buttons and menus answer the pointer and let go of it, and one that cannot work does not", [said isEqual:@"11 11 11 11 01 01 11 11"], said);
}

/// Every part inside the head and none over another, in each width and height a card has.
static void checkPlaces(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSArray<NSDictionary *> *requests = @[asked(1, @"GET", @{}), asked(2, @"DELETE", @{@"status": @503,
                                                                                     @"how": @"changed",
                                                                                     @"ms": @61240,
                                                                                     @"unset": @"its body has no data.title"}),
                                        asked(4, @"OPTIONS", @{@"url": [@"https://a-long-name-of-a-host.eu-west-1.example.test:8443/v2" stringByPaddingToLength:380 withString:@"/orders-of-one/4f7d91aa" startingAtIndex:0]}), asked(3, @"POST", @{@"status": @0,
                                                                                                                                                                                                                                                    @"error": @"The certificate for this server is invalid. You might be connecting to a server that is pretending to be “cdn.example.test”."})];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSDictionary *one in requests)
      for (int wide = 392; wide <= 900; wide += 27)
        for (NSNumber *tall in @[@240, @700]) {
          MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, wide, 10)];
          [head showEntry:one];
          [head setFrameSize:NSMakeSize(wide, [head highIn:NSMakeSize(wide, tall.doubleValue)])];
          [head layoutSubtreeIfNeeded];
          NSMutableArray<NSView *> *parts = [NSMutableArray array];
          for (NSView *part in head.subviews)
            // the chip's ground lies under its words
            if (!part.hidden && part.identifier && ![part.identifier isEqual:@"networkChip"]) [parts addObject:part];
          // the row of deeds is as wide as its words ask, and is given no less
          NSView *deeds = MVFindControl(head, @"networkRepeat").superview;
          if (deeds.intrinsicContentSize.width > wide) [wrong addObject:[NSString stringWithFormat:@"%@ deeds ask %.0f of %d", turkish, deeds.intrinsicContentSize.width, wide]];
          NSTextField *status = fieldOf(head, @"networkStatus");
          double lines = NSHeight(status.frame) / MVLineHeight(status.font);
          if (lines > 2.5) [wrong addObject:[NSString stringWithFormat:@"%@ status on %.1f lines at %d × %@, beside deeds of %.0f", turkish, lines, wide, tall, deeds.intrinsicContentSize.width]];
          for (NSView *part in parts) {
            NSRect here = [part alignmentRectForFrame:part.frame];
            BOOL inside = NSContainsRect(NSInsetRect(head.bounds, -0.5, -0.5), here);
            for (NSView *other in parts)
              if (other != part && !NSIsEmptyRect(NSIntersectionRect(here, [other alignmentRectForFrame:other.frame]))) inside = NO;
            if (!inside) [wrong addObject:[NSString stringWithFormat:@"%@ %@ at %d × %@: %@", turkish, part.identifier, wide, tall, NSStringFromRect(here)]];
          }
        }
  }
  MVTestTurkish(NO);
  MVCheck(@"head: at every width and height of a card each part stands whole in it and over no other, in English and Turkish", !wrong.count, [NSString stringWithFormat:@"%lu: %@", (unsigned long)wrong.count, [[wrong subarrayWithRange:NSMakeRange(0, MIN(wrong.count, 3))] componentsJoinedByString:@" | "]]);
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 732, 10)];
    [head showEntry:asked(1, @"GET", @{@"ms": @143,
                                       @"bytes": @3174,
                                       @"at": @"2026-01-02T12:41:00.000Z"})];
    CGFloat low = [head highIn:NSMakeSize(732, 240)], high = [head highIn:NSMakeSize(732, 700)];
    NSString *where = turkish.boolValue ? @" in Turkish" : @"";
    MVCheck([NSString stringWithFormat:@"head: in a low card the buttons stand on its first line, so that its body has the room%@", where], low <= 48 && high >= low + 28, [NSString stringWithFormat:@"%.0f, %.0f", low, high]);
    [head highIn:NSMakeSize(732, 240)];
    [head setFrameSize:NSMakeSize(732, low)];
    [head layoutSubtreeIfNeeded];
    NSTextField *facts = fieldOf(head, @"networkFacts"), *status = fieldOf(head, @"networkStatus");
    BOOL beside = NSMinX(facts.frame) > NSMaxX(status.frame) - 1 && NSHeight(facts.frame) < MVLineHeight(facts.font) * 1.5;
    NSString * (^words)(NSString *) = ^(NSString *name) { return [(id<MVShowsWords>)MVFindControl(head, name) shownWords]; };
    MVCheck([NSString stringWithFormat:@"head: the figures of a low card stand on one line, and Repeat and Answer It Yourself keep their words beside them%@", where], beside && words(@"networkRepeat").length && words(@"networkMockFrom").length, [NSString stringWithFormat:@"%@ beside %@, %@, %@", NSStringFromRect(facts.frame), NSStringFromRect(status.frame), words(@"networkRepeat"), words(@"networkMockFrom")]);
  }
  MVTestTurkish(NO);
}

void MVCheckNetworkHead(void) {
  checkEnds();
  checkTitle();
  checkDeeds();
  checkOfFile();
  checkCopies();
  checkPointer();
  checkPlaces();
}
