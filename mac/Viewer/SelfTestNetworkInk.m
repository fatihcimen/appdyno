// What a colour says in the Network window, and the flat ground it says it on: a stripe by the row under each host's
// heading too, one hue for what failed, one for what waits, one for a rule's doing and one for a method that writes, a
// JSON body's parts told apart in its text and its tree, Stop with no gradient, and the words of its bar read in a
// window behind others, where AppKit fades its own.
#import "NetworkColumns.h"
#import "NetworkSources.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"
#import "WindowParts.h"
#import "Words.h"

/// A colour as its three parts, as `look` draws it.
static NSString *hue(NSColor *_Nullable color) {
  NSColor *plain = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return plain ? [NSString stringWithFormat:@"%.2f %.2f %.2f", plain.redComponent, plain.greenComponent, plain.blueComponent] : @"none";
}

static BOOL same(NSColor *_Nullable one, NSColor *other) {
  return [hue(one) isEqual:hue(other)];
}

static double light(NSColor *color) {
  double part[3] = {color.redComponent, color.greenComponent, color.blueComponent};
  for (int i = 0; i < 3; i++) part[i] = part[i] <= 0.04045 ? part[i] / 12.92 : pow((part[i] + 0.055) / 1.055, 2.4);
  return 0.2126 * part[0] + 0.7152 * part[1] + 0.0722 * part[2];
}

/// How far the strongest of what is drawn in a part of a picture stands from its commonest colour, what is see-through
/// in it over the ground of the window: words from what they stand on. Read off the picture as numbers, in one space for
/// every Mac: a colour asked of a picture is told as of another space, and read by the display it was made on.
static double strongest(NSBitmapImageRep *drawn, NSRect box, NSWindow *window) {
  NSBitmapImageRep *rep = [drawn bitmapImageRepByConvertingToColorSpace:NSColorSpace.sRGBColorSpace renderingIntent:NSColorRenderingIntentDefault];
  __block NSColor *page = nil;
  [window.effectiveAppearance performAsCurrentDrawingAppearance:^{
    page = [window.backgroundColor colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  }];
  NSCountedSet<NSString *> *seen = [NSCountedSet set];
  NSMutableDictionary<NSString *, NSNumber *> *lights = [NSMutableDictionary dictionary];
  for (NSInteger y = (NSInteger)NSMinY(box); y < (NSInteger)NSMaxY(box); y++)
    for (NSInteger x = (NSInteger)NSMinX(box); x < (NSInteger)NSMaxX(box); x++) {
      NSUInteger is[5] = {0};
      [rep getPixel:is atX:x y:y];
      double clear = rep.hasAlpha ? is[3] / 255.0 : 1, by = rep.bitmapFormat & NSBitmapFormatAlphaNonpremultiplied ? 255 : 255 * MAX(clear, 1 / 255.0);
      NSColor *color = [NSColor colorWithSRGBRed:MIN(is[0] / by, 1) green:MIN(is[1] / by, 1) blue:MIN(is[2] / by, 1) alpha:clear];
      if (color.alphaComponent < 1) color = [page blendedColorWithFraction:color.alphaComponent ofColor:[color colorWithAlphaComponent:1]];
      NSString *key = hue(color);
      [seen addObject:key];
      if (!lights[key]) lights[key] = @(light(color));
    }
  NSString *ground = nil;
  for (NSString *key in seen)
    if (!ground || [seen countForObject:key] > [seen countForObject:ground]) ground = key;
  double most = 1;
  for (NSString *key in seen) {
    // a colour of a pixel or two is where two shapes meet, and no word
    if ([seen countForObject:key] < 4) continue;
    double a = lights[key].doubleValue, b = lights[ground].doubleValue;
    most = MAX(most, (MAX(a, b) + 0.05) / (MIN(a, b) + 0.05));
  }
  return most;
}

/// How far what a view draws in a part of itself stands from its ground, in its window as it is drawn whole.
static double readsIn(NSView *view, NSRect part) {
  NSView *root = view.window.contentView.superview;
  [view.window displayIfNeeded];
  NSBitmapImageRep *rep = MVTwoPixels(root.bounds.size);
  [root cacheDisplayInRect:root.bounds toBitmapImageRep:rep];
  NSRect box = [view convertRect:part toView:root];
  double scale = rep.pixelsWide / NSWidth(root.bounds);
  if (!root.isFlipped) box.origin.y = NSHeight(root.bounds) - NSMaxY(box);
  return strongest(rep, NSMakeRect(NSMinX(box) * scale, NSMinY(box) * scale, NSWidth(box) * scale, NSHeight(box) * scale), view.window);
}

double MVReadsInWindow(NSView *view) {
  return readsIn(view, view.bounds);
}

/// The same of a control in the toolbar, from its own drawing: a picture of a whole dark window has its toolbar white.
double MVReadsAlone(NSView *view) {
  NSBitmapImageRep *rep = [view bitmapImageRepForCachingDisplayInRect:view.bounds];
  [view cacheDisplayInRect:view.bounds toBitmapImageRep:rep];
  return strongest(rep, NSMakeRect(0, 0, rep.pixelsWide, rep.pixelsHigh), view.window);
}

/// The stripe of each row as it is drawn, by its key: one colour from the row's top to its foot, or `cut`.
static NSString *stripes(NSTableView *table, NSArray<MVRow *> *shown) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSInteger row = 0; row < table.numberOfRows; row++) {
    NSRect box = [table rectOfRow:row];
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:4 pixelsHigh:(NSInteger)NSHeight(box) bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSCalibratedRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    [NSGraphicsContext saveGraphicsState];
    NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    NSAffineTransform *to = [NSAffineTransform transform];
    [to translateXBy:0 yBy:-NSMinY(box)];
    [to concat];
    [table drawBackgroundInClipRect:NSMakeRect(0, NSMinY(box), 4, NSHeight(box))];
    [NSGraphicsContext restoreGraphicsState];
    // a bitmap's first line is its top, and what was drawn stands from its foot: the colours are compared, not the places
    NSMutableSet<NSString *> *tones = [NSMutableSet set];
    for (NSInteger y = 0; y < rep.pixelsHigh; y++) [tones addObject:[NSString stringWithFormat:@"%.2f", [rep colorAtX:1 y:y].alphaComponent]];
    [said addObject:[NSString stringWithFormat:@"%@%@", shown[(NSUInteger)row].header ? @"#" : @"", tones.count == 1 ? tones.anyObject : @"cut"]];
  }
  return [said componentsJoinedByString:@" "];
}

static void checkStripes(MVNetworkPane *pane) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSInteger i = 1; i <= 9; i++) [all addObject:MVNetworkRequest(i, @"GET", [NSString stringWithFormat:@"https://%@.test/v1/%ld", i <= 4 ? @"a" : @"b", (long)i], 200, 5)];
  [pane show:MVNetworkProbing(all)];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane choose:@"networkByHost"];
  [pane.home layoutIfNeeded];
  NSString *byHost = stripes(list.tableView, list.shown);
  [pane choose:@"networkByNone"];
  [pane.home layoutIfNeeded];
  NSString *byTime = stripes(list.tableView, list.shown);
  NSArray<NSString *> *grouped = [byHost componentsSeparatedByString:@" "], *flat = [byTime componentsSeparatedByString:@" "];
  BOOL turns = flat.count == 9 && grouped.count == 11;
  for (NSUInteger i = 1; i < flat.count; i++) turns = turns && ![flat[i] isEqual:flat[i - 1]];
  // under a host's heading too, no two requests that follow each other have one stripe
  for (NSUInteger i = 1; i < grouped.count; i++) turns = turns && ![grouped[i] isEqual:grouped[i - 1]];
  // endpoints closed over their requests are the lines of the list, striped as it is, and an open one heads its own
  [pane choose:@"networkByEndpoint"];
  [pane.home layoutIfNeeded];
  NSString *closed = stripes(list.tableView, list.shown);
  NSArray<NSString *> *lines = [closed componentsSeparatedByString:@" "];
  [list turnGroup:list.shown[2].title];
  [pane.home layoutIfNeeded];
  NSArray<NSString *> *open = [stripes(list.tableView, list.shown) componentsSeparatedByString:@" "];
  BOOL striped = lines.count == 9 && open.count == 10 && [open[2] isEqual:grouped[0]] && ![lines containsObject:grouped[0]];
  for (NSUInteger i = 1; i < lines.count; i++) striped = striped && ![lines[i] isEqual:lines[i - 1]];
  MVCheck(@"ink: closed endpoints are striped as the lines of a list, and an open one stands on a band over its requests", striped, [NSString stringWithFormat:@"%@ ; %@", closed, [open componentsJoinedByString:@" "]]);
  [pane choose:@"networkByNone"];
  MVCheck(@"ink: each request's stripe is its own from its top to its foot, also under a row for each host", turns && ![byHost containsString:@"cut"] && ![byTime containsString:@"cut"], [NSString stringWithFormat:@"%@ ; %@", byHost, byTime]);
}

static NSDictionary *with(NSDictionary *request, NSDictionary *more) {
  NSMutableDictionary *all = [request mutableCopy];
  [all addEntriesFromDictionary:more];
  return all;
}

static void checkStatuses(MVNetworkPane *pane) {
  [pane show:MVNetworkProbing(@[
          MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5),
          MVNetworkRequest(2, @"GET", @"https://a.test/gone", 404, 5),
          MVNetworkRequest(3, @"POST", @"https://a.test/down", 503, 5),
          with(MVNetworkRequest(4, @"GET", @"https://a.test/cut", 200, 5), @{@"error": @"The network connection was lost.",
                                                                             @"code": @-1005}),
          @{@"id": @5,
            @"method": @"GET",
            @"url": @"https://a.test/off",
            @"ms": @5,
            @"error": @"The Internet connection appears to be offline.",
            @"code": @-1009},
          with(MVNetworkRequest(6, @"PUT", @"https://a.test/mock", 500, 5), @{@"how": @"mocked"}),
          with(MVNetworkRequest(7, @"DELETE", @"https://a.test/slow", 200, 5), @{@"how": @"delayed"}),
          @{@"id": @8,
            @"method": @"PATCH",
            @"url": @"https://a.test/wait",
            @"ms": @5,
            @"inFlight": @YES,
            @"holding": @{@"at": @"request", @"key": @"8-1"}},
          with(MVNetworkRequest(9, @"HEAD", @"https://a.test/graph", 200, 5), @{@"graphqlErrors": @YES}),
        ])];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane.home layoutIfNeeded];
  MVNetworkCell * (^cell)(NSInteger, NSString *) = ^(NSInteger row, NSString *column) {
    return (MVNetworkCell *)[list.tableView viewAtColumn:[list.tableView columnWithIdentifier:column] row:row makeIfNecessary:YES];
  };
  NSDictionary<NSNumber *, NSColor *> *chips = @{@1: MVMarkRed(),
                                                 @2: MVMarkRed(),
                                                 @3: MVMarkRed(),
                                                 @4: MVMarkRed(),
                                                 @5: MVAgent(),
                                                 @7: MVOrange()};
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSInteger row = 0; row < 9; row++) {
    MVNetworkCell *status = cell(row, @"status");
    NSColor *want = chips[@(row)];
    if (status.chip != (want != nil) || !same(status.ink, want ?: MVInkColor())) [wrong addObject:[NSString stringWithFormat:@"%ld %@ chip %d in %@", (long)row + 1, status.words, status.chip, hue(status.ink)]];
  }
  MVCheck(@"ink: only what failed, what a rule answered and what waits for a person has its status on a ground of its hue, a good status whose answer was cut off among what failed", !wrong.count, [wrong componentsJoinedByString:@", "]);
  NSArray<MVRow *> *rows = pane.rows;
  BOOL red = same(rows[1].tint, MVMarkRed()) && same(rows[2].tint, MVMarkRed()) && same(rows[3].tint, MVMarkRed()) && same(rows[4].tint, MVMarkRed()) && same(rows[8].tint, MVMarkRed());
  // a status that failed has a chip for its shape; what a status does not say has a mark, each kind one of its own
  NSSet *shapes = [NSSet setWithArray:@[rows[4].symbol, rows[5].symbol, rows[7].symbol, rows[8].symbol]];
  MVCheck(@"ink: red is what failed, whoever failed it, in a chip or by a mark, each kind a shape of its own; amber waits, and purple is a rule's", red && shapes.count == 4 && !rows[1].symbol && !rows[2].symbol && same(rows[7].tint, MVMarkAmber()) && same(rows[5].tint, MVAgent()) && same(rows[6].tint, MVAgent()), [[rows valueForKey:@"symbol"] componentsJoinedByString:@" "]);
  NSMutableArray<NSString *> *methods = [NSMutableArray array];
  for (NSInteger row = 0; row < 9; row++) [methods addObject:same(cell(row, @"method").ink, MVAccent()) ? @"blue" : same(cell(row, @"method").ink, MVQuietColor()) ? @"quiet"
                                                                                                                                                                   : @"other"];
  MVCheck(@"ink: a method that writes is blue, and one that reads quiet", [[methods componentsJoinedByString:@" "] isEqual:@"quiet quiet blue quiet quiet blue blue blue quiet"], [methods componentsJoinedByString:@" "]);
}

static void checkJson(void) {
  NSString *json = @"{\"name\" : \"Ada\",\"count\":42,\"off\":false,\"none\":null,\"key\":\"•••\",\"pin\":•••,\"list\":[-1.5,\"name\"]}";
  MVBodyView *body = [[MVBodyView alloc] initWithFrame:NSMakeRect(0, 0, 420, 400)];
  [body showParts:@{@"responseBody": json} of:@{@"id": @"1"}];
  // a string in a list is a value, though a key has its letters: the line it ends in the text, its place in the tree
  NSDictionary<NSString *, NSArray<NSArray *> *> *want = @{
    @"networkText": @[@[@"\"name\": ", MVAccent()], @[@"\"Ada\"", MVInkColor()], @[@"42", MVAgent()], @[@"false", MVOrange()], @[@"null", MVOrange()], @[@"\"•••\"", MVQuietColor()], @[@"•••,", MVQuietColor()], @[@"-1.5", MVAgent()], @[@"{", MVQuietColor()], @[@"\"name\"\n", MVInkColor()]],
    @"networkTree": @[@[@"name: ", MVAccent()], @[@": \"Ada\"", MVQuietColor()], @[@"\"Ada\"", MVInkColor()], @[@"42", MVAgent()], @[@"false", MVOrange()], @[@"null", MVOrange()], @[@"\"•••\"", MVQuietColor()], @[@"•••", MVQuietColor()], @[@"0: ", MVQuietColor()], @[@"-1.5", MVAgent()], @[@"\"name\"", MVInkColor()]],
  };
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *mode in want) {
    [(NSButton *)MVFindControl(body, mode) performClick:nil];
    for (NSArray *one in want[mode])
      if (!same([body inkOf:one[0]], one[1])) [wrong addObject:[NSString stringWithFormat:@"%@ %@ %@", mode, one[0], hue([body inkOf:one[0]])]];
  }
  [(NSButton *)MVFindControl(body, @"networkTree") performClick:nil];
  MVCheck(@"ink: a JSON body tells its keys, strings, numbers and true, false and null apart, alike in its text and its tree, and what is hidden is quiet", !wrong.count, [wrong componentsJoinedByString:@", "]);
}

static void checkBar(void) {
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    MVNetworkPane *fresh = [MVNetworkPane new];
    fresh.onSend = ^(__unused NSDictionary *message) {
    };
    [fresh openWindow:YES];
    fresh.home.appearance = [NSAppearance appearanceNamed:look];
    MVAccentButton *begin = (MVAccentButton *)MVFindControl(fresh, @"networkBegin");
    MVBarAct *go = [fresh valueForKey:@"_go"];
    [fresh show:@{@"op": @"network",
                  @"capturing": @NO,
                  @"ways": @[@"bytes"]}];
    BOOL starts = begin && !begin.quiet && !begin.isHiddenOrHasHiddenAncestor && go.hue;
    [fresh.home layoutIfNeeded];
    MVPump(0.05);
    NSMutableArray<NSNumber *> *still = [NSMutableArray array];
    for (NSString *name in @[@"_clear", @"_throttle", @"_ruled"]) [still addObject:@(MVReadsAlone([fresh valueForKey:name]))];
    [fresh show:with(MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/down", 503, 5)]), @{@"throttle": @"3g"})];
    [fresh.home layoutIfNeeded];
    MVPump(0.1);
    BOOL stops = begin.isHiddenOrHasHiddenAncestor && !go.hue && [go.symbol isEqual:@"stop.circle"];
    if ([look isEqual:NSAppearanceNameAqua]) MVCheck(@"ink: Start has the gradient in the card alone, its mark in the toolbar is red, and Stop, once a capture runs, is plain", starts && stops, [NSString stringWithFormat:@"start %d stop %d", starts, stops]);
    BOOL fainter = YES;
    NSMutableArray<NSString *> *drawn = [NSMutableArray array];
    for (NSString *name in @[@"_clear", @"_throttle", @"_ruled"]) {
      double off = still[drawn.count].doubleValue, on = MVReadsAlone([fresh valueForKey:name]);
      fainter = fainter && off > 1.5 && off < on * 0.7;
      [drawn addObject:[NSString stringWithFormat:@"%@ %.1f off, %.1f on", name, off, on]];
    }
    MVCheck([NSString stringWithFormat:@"ink: a button of the toolbar that does nothing now is drawn fainter than one that does, %@", MVIsDark(fresh.home.appearance) ? @"dark" : @"light"], fainter, [drawn componentsJoinedByString:@", "]);
    double failed = MVReadsInWindow(MVFindControl(fresh, @"networkFailed")), speed = MVReadsAlone([fresh valueForKey:@"_throttle"]);
    MVCheck([NSString stringWithFormat:@"ink: Failed and the network's speed read at 4.5:1 or more with the window behind others, %@", MVIsDark(fresh.home.appearance) ? @"dark" : @"light"], !fresh.home.isKeyWindow && failed >= 4.5 && speed >= 4.5, [NSString stringWithFormat:@"Failed %.2f, 3G %.2f", failed, speed]);
    [fresh leaveHome];
  }
}

/// The colours of one line across a view, how many there are: one where nothing is drawn on its ground.
static NSUInteger tones(NSView *view, CGFloat up) {
  NSView *root = view.window.contentView.superview;
  [view.window displayIfNeeded];
  NSBitmapImageRep *rep = [root bitmapImageRepForCachingDisplayInRect:root.bounds];
  [root cacheDisplayInRect:root.bounds toBitmapImageRep:rep];
  NSRect box = [view convertRect:view.bounds toView:nil];
  double scale = rep.pixelsWide / NSWidth(root.bounds);
  NSInteger line = (NSInteger)((NSHeight(root.bounds) - NSMinY(box) - up) * scale);
  NSMutableSet<NSString *> *all = [NSMutableSet set];
  for (NSInteger x = (NSInteger)((NSMinX(box) + 20) * scale); x < (NSInteger)((NSMaxX(box) - 20) * scale); x++) [all addObject:hue([rep colorAtX:x y:line])];
  return all.count;
}

/// What stands beside the list and what is left as it goes: one line between them while a request is open, none after;
/// and a paused one's editor as wide as its card.
static void checkSplit(MVNetworkPane *pane) {
  NSDictionary *paused = @{@"id": @2,
                           @"method": @"POST",
                           @"url": @"https://a.test/pay",
                           @"ms": @400,
                           @"inFlight": @YES,
                           @"holding": @{@"at": @"request", @"key": @"2-1"}};
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5), paused])];
  [pane chooseRequest:@"1"];
  [pane.home layoutIfNeeded];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSUInteger open = tones(list.superview.superview, 40);
  [pane chooseRequest:@""];
  [pane.home layoutIfNeeded];
  NSUInteger closed = tones(list.superview.superview, 40);
  MVCheck(@"ink: one line parts the list from the request open beside it, and goes with it", open == 2 && closed == 1, [NSString stringWithFormat:@"%lu tones open, %lu closed", open, closed]);
  [pane chooseRequest:@"2"];
  [pane.home layoutIfNeeded];
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSView *held = [card valueForKey:@"_held"];
  NSRect at = [held convertRect:held.bounds toView:card];
  MVCheck(@"ink: a paused request's editor stands across its card, as far in on each side", held && !held.hidden && fabs(NSMinX(at) - 14) < 0.5 && fabs(NSMaxX(card.bounds) - NSMaxX(at) - 14) < 0.5, [NSString stringWithFormat:@"%@ in %@", NSStringFromRect(at), NSStringFromRect(card.bounds)]);
  MVNetworkCell *status = [list.tableView viewAtColumn:[list.tableView columnWithIdentifier:@"status"] row:1 makeIfNecessary:YES];
  MVCheck(@"ink: a paused request says so in its status", [status.words isEqual:MVWord(@"Paused")] && status.chip, status.words);
  [pane chooseRequest:@""];
}

static void checkWords(void) {
  MVTestTurkish(YES);
  NSString *said = MVWordFor(@"Body", @"request"), *push = MVWord(@"Body"), *off = MVWord(@"Network capture is off");
  MVTestTurkish(NO);
  MVCheck(@"ink: in Turkish a request's body is its gövde, a push's its metin, and a capture that is off is no kayıt", [said isEqual:@"Gövde"] && [push isEqual:@"Metin"] && [off isEqual:@"Ağ yakalaması kapalı"], [NSString stringWithFormat:@"%@, %@, %@", said, push, off]);
}

/// What every path begins with is quiet, and from its last part that is no number of a thing's it is in the main ink.
static void checkPaths(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  NSMutableArray<NSString *> *want = [NSMutableArray array], *leads = [NSMutableArray array];
  // each path as it is asked, its endpoint as the parent names it, and what of it leads to the rest
  NSArray<NSArray<NSString *> *> *paths = @[@[@"/v2/orders/81", @"/v2/orders/{id}", @"/v2/"], @[@"/v1/batch", @"/v1/batch", @"/v1/"], @[@"/v2/cart/items/4417/7", @"/v2/cart/items/{id}/{id}", @"/v2/cart/"], @[@"/", @"/", @""], @[@"/81", @"/{id}", @""], @[@"/v2/orders/", @"/v2/orders/", @"/v2/"], @[@"/graphql", @"/graphql · GetCart", @"/"], @[@"/v3/feed", @"", @"/v3/"]];
  for (NSArray<NSString *> *path in paths) {
    NSMutableDictionary *e = [MVNetworkRequest((int)asked.count + 1, @"GET", [@"https://api.shop.test" stringByAppendingString:path[0]], 200, 5) mutableCopy];
    if (path[1].length) e[@"endpoint"] = [@"GET api.shop.test" stringByAppendingString:path[1]];
    [asked addObject:e];
    [want addObject:path[2]];
  }
  [pane show:MVNetworkProbing(asked)];
  [pane.home setContentSize:NSMakeSize(1440, 480)];
  MVPump(0.05);
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  MVNetworkCell * (^cell)(NSUInteger) = ^(NSUInteger row) {
    return (MVNetworkCell *)[table viewAtColumn:[table columnWithIdentifier:@"path"] row:(NSInteger)row makeIfNecessary:YES];
  };
  for (NSUInteger i = 0; i < paths.count; i++) [leads addObject:[cell(i).words substringToIndex:cell(i).lead]];
  MVCheck(@"ink: what leads a path to its last part that is no id is told apart from it", [leads isEqual:want], [leads componentsJoinedByString:@" | "]);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL right = YES;
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    pane.home.appearance = [NSAppearance appearanceNamed:look];
    MVNetworkCell *one = cell(0);
    double lead = [@"/v2/" sizeWithAttributes:@{NSFontAttributeName: one.font}].width;
    NSRect head = NSMakeRect(0, 0, lead - 1, NSHeight(one.bounds)), tail = NSMakeRect(lead + 1, 0, one.needs - lead, NSHeight(one.bounds));
    [pane chooseRequest:@""];
    double quiet = readsIn(one, head), main = readsIn(one, tail);
    // chosen, all of it is in the row's one ink
    [table selectRowIndexes:[NSIndexSet indexSetWithIndex:0] byExtendingSelection:NO];
    double chosenHead = readsIn(cell(0), head), chosenTail = readsIn(cell(0), tail);
    right &= quiet >= 4.5 && main > quiet + 2 && fabs(chosenHead - chosenTail) < 1.5;
    [said addObject:[NSString stringWithFormat:@"%.1f, then %.1f; chosen %.1f, then %.1f", quiet, main, chosenHead, chosenTail]];
  }
  // led by its host in a list with no column for it, the host is as quiet
  [asked addObject:MVNetworkRequest((int)asked.count + 1, @"GET", @"https://pay.shop.test/v1/batch", 200, 5)];
  [pane show:MVNetworkProbing(asked)];
  [pane.home setContentSize:NSMakeSize(760, 480)];
  MVPump(0.05);
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    pane.home.appearance = [NSAppearance appearanceNamed:look];
    [pane chooseRequest:@""];
    MVNetworkCell *one = cell(0);
    double lead = [@"api.shop.test/v2/" sizeWithAttributes:@{NSFontAttributeName: one.font}].width;
    double quiet = readsIn(one, NSMakeRect(0, 0, lead - 1, NSHeight(one.bounds))), main = readsIn(one, NSMakeRect(lead + 1, 0, one.needs - lead, NSHeight(one.bounds)));
    right &= quiet >= 4.5 && main > quiet + 2;
    [said addObject:[NSString stringWithFormat:@"its host %.1f, then %.1f", quiet, main]];
  }
  [pane.home setContentSize:NSMakeSize(1440, 480)];
  // a shape is told from its ground at three to one, on a stripe and off one
  NSMutableArray<NSString *> *bars = [NSMutableArray array];
  BOOL told = YES;
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    pane.home.appearance = [NSAppearance appearanceNamed:look];
    [pane chooseRequest:@""];
    MVPump(0.05);
    [pane.home layoutIfNeeded];
    for (NSInteger row = 0; row < 2; row++) {
      MVNetworkSpanCell *span = [table viewAtColumn:[table columnWithIdentifier:@"timeline"] row:row makeIfNecessary:YES];
      double stands = readsIn(span, NSInsetRect(span.bar, -6, -4));
      told &= stands >= 3;
      [bars addObject:[NSString stringWithFormat:@"%.1f", stands]];
    }
  }
  MVCheck(@"ink: a bar of the timeline stands out from its row in light and dark", told, [bars componentsJoinedByString:@", "]);
  [pane leaveHome];
  MVCheck(@"ink: a path's beginning, its host too where it is led by one, is in the quiet ink and the rest in the main one, and in one on a row chosen", right, [said componentsJoinedByString:@" | "]);
}

/// The columns' names are quiet over the requests, and the one the list is sorted by stands out among them.
static void checkNames(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5)])];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane.home setContentSize:NSMakeSize(760, 480)];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL right = YES;
  pane.home.appearance = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
  MVPump(0.05);
  // by when each began, before anyone sorted it
  double first = MVReadsInWindow(list.tableView.headerView);
  MVCheck(@"ink: as the list opens, the column it is sorted by is told from the others", first > 11, [NSString stringWithFormat:@"%.1f", first]);
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    pane.home.appearance = [NSAppearance appearanceNamed:look];
    // by the host, whose column a narrow list has not
    [list sortBy:@"host"];
    MVPump(0.05);
    double quiet = MVReadsInWindow(list.tableView.headerView);
    [list sortBy:@"path"];
    MVPump(0.05);
    double sorted = MVReadsInWindow(list.tableView.headerView);
    right &= quiet >= 4.5 && quiet < 11 && sorted > quiet + 2;
    [said addObject:[NSString stringWithFormat:@"%.1f, sorted %.1f", quiet, sorted]];
  }
  [pane leaveHome];
  MVCheck(@"ink: the columns' names are in the quiet ink, and the one the list is sorted by in the main one, in light and dark", right, [said componentsJoinedByString:@" | "]);
}

/// The sidebar's rows on its ground, the one chosen with the keyboard and without: all, failed, a heading, two hosts.
static void checkSources(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1280, 700)];
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5), MVNetworkRequest(2, @"GET", @"https://b.test/ok", 200, 5)])];
  [pane act:@"networkHideHost" on:@"2"];
  NSTableView *table = ((MVNetworkSources *)[pane valueForKey:@"_sources"]).tableView;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL right = YES;
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    pane.home.appearance = [NSAppearance appearanceNamed:look];
    for (NSNumber *keyed in @[@NO, @YES]) {
      [table rowViewAtRow:0 makeIfNecessary:YES].emphasized = keyed.boolValue;
      MVPump(0.05);
      for (NSInteger row = 0; row < table.numberOfRows; row++) {
        NSView *cell = [table viewAtColumn:0 row:row makeIfNecessary:YES];
        double most = readsIn(cell, NSMakeRect(24, 0, NSWidth(cell.bounds) / 2, NSHeight(cell.bounds))), count = row == 2 ? most : readsIn(cell, NSMakeRect(NSWidth(cell.bounds) - 8, 0, 8, NSHeight(cell.bounds)));
        right &= most >= 4.5 && count >= 4.5;
        [said addObject:[NSString stringWithFormat:@"%.1f %.1f", most, count]];
      }
    }
  }
  [pane leaveHome];
  MVCheck(@"ink: each row of the sidebar and how many it says read at 4.5:1 or more, the one chosen too, in light and dark", right && said.count == 20, [said componentsJoinedByString:@", "]);
}

void MVCheckNetworkInk(MVNetworkPane *pane) {
  MVCheckNetworkChosen();
  checkNames();
  checkPaths();
  checkStripes(pane);
  checkStatuses(pane);
  checkSplit(pane);
  checkJson();
  checkBar();
  checkWords();
  checkSources();
}
