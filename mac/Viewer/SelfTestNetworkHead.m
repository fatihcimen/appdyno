// The head of a request's card in the Network window, checked in a window kept behind: how it says a request ended, its
// address and its reason, what is done with it by a button, and where each stands as the card narrows and lowers.
#import "Choices.h"
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Window.h"
#import "Words.h"

static NSDictionary *asked(NSInteger number, NSString *method, NSDictionary *more) {
  NSMutableDictionary *all = [@{@"id": @(number),
                                @"method": method,
                                @"url": @"https://api.example.test/v2/orders/81?expand=items,address&locale=en-GB",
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
    @[asked(1, @"GET", @{}), @"200 OK | GET · 212 ms · 1.4 KB"],
    @[asked(2, @"POST", @{@"status": @404}), @"*404 Not Found | POST · 212 ms · 1.4 KB"],
    @[asked(3, @"GET", @{@"error": lost,
                         @"code": @-1005}),
      @"200 OK | Connection lost · GET · 212 ms · 1.4 KB | The network connection was lost."],
    @[asked(4, @"GET", @{@"status": @0,
                         @"bytes": @0,
                         @"error": @"socket hang up"}),
      @"*Failed | GET · 212 ms | socket hang up"],
    @[asked(5, @"POST", @{@"status": @503,
                          @"how": @"mocked"}),
      @"*503 Service Unavailable | Mocked · POST · 212 ms · 1.4 KB"],
    @[asked(6, @"GET", @{@"how": @"changed", @"unset": @"its body has no data.title"}), @"200 OK | Changed by a rule · GET · 212 ms · 1.4 KB | Not set: its body has no data.title"],
    @[asked(7, @"POST", @{@"graphqlErrors": @YES}), @"200 OK | GraphQL errors · POST · 212 ms · 1.4 KB"],
    @[asked(8, @"GET", @{@"status": @0,
                         @"ms": @0,
                         @"bytes": @0,
                         @"holding": @{@"at": @"request"}}),
      @"*Request paused | GET"],
  ];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray *one in ends) {
    NSString *said = saidOf(head, one[0]);
    if (![said isEqual:one[1]]) [wrong addObject:said];
  }
  MVCheck(@"head: a failure, a pause and a mock stand in a chip, what went well plain, each with its words, its method, its time and its size, and why it failed whole", !wrong.count, [wrong componentsJoinedByString:@" / "]);
}

static BOOL same(NSColor *a, NSColor *b) {
  NSColor *x = [a colorUsingColorSpace:NSColorSpace.sRGBColorSpace], *y = [b colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return fabs(x.redComponent - y.redComponent) + fabs(x.greenComponent - y.greenComponent) + fabs(x.blueComponent - y.blueComponent) < 0.01;
}

/// The address: two lines at the most, its host and its path in ink, what it asks quiet, all of it under the pointer.
static void checkAddress(void) {
  MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 420, 200)];
  NSString *url = [@"https://api.example.test/v2/orders/81?trace=" stringByPaddingToLength:400 withString:@"4f7d91aa" startingAtIndex:0];
  [head showEntry:asked(1, @"GET", @{@"url": url})];
  [head layoutSubtreeIfNeeded];
  NSTextField *address = fieldOf(head, @"networkAddress");
  NSAttributedString *set = address.attributedStringValue;
  NSColor * (^ink)(NSString *) = ^NSColor *(NSString *of) {
    return [set attribute:NSForegroundColorAttributeName atIndex:[url rangeOfString:of].location effectiveRange:NULL];
  };
  CGFloat line = MVLineHeight(MVPaneMono(12, NSFontWeightRegular));
  BOOL inks = same(ink(@"https"), MVQuietColor()) && same(ink(@"api."), MVInkColor()) && same(ink(@"/v2"), MVInkColor()) && same(ink(@"?trace"), MVQuietColor());
  MVCheck(@"head: an address stands on two lines at most, its host and path in ink and the rest quiet, to be selected, and whole under the pointer", inks && address.selectable && NSHeight(address.frame) <= 2 * line + 4 && NSHeight(address.frame) > line + 4 && [address.toolTip hasSuffix:url], [NSString stringWithFormat:@"%.0f high, a line %.0f, inks %d", NSHeight(address.frame), line, inks]);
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
  NSArray<NSButton *> *all = @[repeat, mock, more];
  NSString * (^words)(CGFloat) = ^(CGFloat wide) {
    [head highIn:NSMakeSize(wide, 600)];
    return [[(NSArray *)all valueForKey:@"shownWords"] componentsJoinedByString:@" "];
  };
  NSString *wide = words(480), *narrow = words(479);
  MVCheck(@"head: Repeat, Mock and More have their words from 480 points, and are their marks alone under it, each with its name", [wide isEqual:@"Repeat Mock… More"] && [narrow isEqual:@"  "] && [repeat.toolTip isEqual:@"Repeat"] && [mock.toolTip isEqual:@"Mock This Answer…"] && [mock.accessibilityLabel isEqual:@"Mock This Answer…"] && [more.accessibilityLabel isEqual:@"More"], [NSString stringWithFormat:@"%@ | %@ | %@ %@", wide, narrow, repeat.toolTip, mock.toolTip]);
  [repeat performClick:nil];
  head.whyOff = ^NSString *(NSString *name) {
    return [name isEqual:@"networkMockFrom"] ? @"Requires an active capture" : nil;
  };
  [mock performClick:nil];
  [repeat performClick:nil];
  MVCheck(@"head: one that cannot work now is dim, says why and does nothing, and the others work", [did isEqual:@[@"networkRepeat", @"networkRepeat"]] && !mock.enabled && repeat.enabled && [mock.toolTip isEqual:MVWord(@"Requires an active capture")], [NSString stringWithFormat:@"%@ | %@", did, mock.toolTip]);
}

/// Every part inside the head and none over another, in each width and height a card has.
static void checkPlaces(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSArray<NSDictionary *> *requests = @[asked(1, @"GET", @{}), asked(2, @"DELETE", @{@"status": @503,
                                                                                     @"how": @"changed",
                                                                                     @"ms": @61240,
                                                                                     @"unset": @"its body has no data.title"}),
                                        asked(3, @"POST", @{@"status": @0,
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
  MVNetworkHead *head = [[MVNetworkHead alloc] initWithFrame:NSMakeRect(0, 0, 732, 10)];
  [head showEntry:asked(1, @"GET", @{})];
  CGFloat low = [head highIn:NSMakeSize(732, 240)], high = [head highIn:NSMakeSize(732, 700)];
  MVCheck(@"head: in a low card the buttons stand on its first line, so that its body has the room", low <= 48 && high >= low + 28, [NSString stringWithFormat:@"%.0f, %.0f", low, high]);
}

void MVCheckNetworkHead(void) {
  checkEnds();
  checkAddress();
  checkDeeds();
  checkPlaces();
}
