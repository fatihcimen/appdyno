// A request's body on its card, checked in a window kept behind: a JSON one as a tree and as its text, what a person looks
// for in it, what they do with one value of it, and a picture.
#import "Choices.h"
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Toast.h"
#import "Viewer.h"
#import "Words.h"

/// The body that came back, on the card of the request chosen.
static MVBodyView *answerOf(MVNetworkPane *pane) {
  return (MVBodyView *)MVNetworkPageOf([pane valueForKey:@"_detailView"], @"networkResponse");
}

static NSOutlineView *treeOf(MVNetworkPane *pane) {
  return (NSOutlineView *)MVViewNamed(answerOf(pane), @"networkTreeRows");
}

/// A fresh pane's card on the request of these parts, its section of what came back chosen.
static MVBodyView *bodyOn(MVNetworkPane *fresh, NSDictionary *parts) {
  NSMutableDictionary *entry = [parts[@"request"] mutableCopy];
  entry[@"id"] = parts[@"id"];
  [fresh show:@{@"op": @"network",
                @"capturing": @"probe",
                @"since": @(NSDate.date.timeIntervalSince1970 * 1000 - 4000000),
                @"bodies": @YES,
                @"entries": @[entry]}];
  [[fresh valueForKey:@"_list"] selectKey:[parts[@"id"] description]];
  [fresh show:@{@"op": @"network", @"detail": parts}];
  MVNetworkChooseTab([fresh valueForKey:@"_detailView"], @"networkResponse");
  return answerOf(fresh);
}

/// These parts with another body come back.
static NSDictionary *with(NSDictionary *parts, NSString *body) {
  NSMutableDictionary *all = [parts mutableCopy];
  all[@"responseBody"] = body;
  all[@"responseBodySize"] = @(body.length);
  return all;
}

static NSString *lines(NSArray<NSString *> *all) {
  return [all componentsJoinedByString:@"\n"];
}

static NSString *place(NSUInteger at, NSUInteger all) {
  return MVFormat(@"%@ of %@", @[MVCount(at), MVCount(all)]);
}

/// The row that is chosen in the tree, as it reads.
static NSString *chosen(NSOutlineView *tree) {
  NSInteger row = tree.selectedRow;
  return row < 0 ? @"" : ((id<MVShowsWords>)[tree viewAtColumn:0 row:row makeIfNecessary:YES]).shownWords;
}

static NSString *copied(void) {
  return [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @"";
}

/// The tree: first for a JSON body, its rows, what a closed one says, and the path of the one chosen.
static void checkTree(MVWindow *window, MVNetworkPane *pane, NSDictionary *json) {
  MVBodyView *body = answerOf(pane);
  NSOutlineView *tree = treeOf(pane);
  NSMutableArray<NSString *> *modes = [NSMutableArray array];
  for (NSString *name in @[@"networkTree", @"networkText", @"networkShape"]) {
    NSButton *chip = MVFindControl(body, name);
    if (MVStands(chip, body)) [modes addObject:[NSString stringWithFormat:@"%@ %@", chip.title, chip.accessibilityValue]];
  }
  MVLook(window, @"request-tree");
  MVCheck(@"body: how it is shown stands in words, a JSON body's tree first, then what it is and its size; one with no shape offers none", [modes isEqual:(@[[MVWord(@"Tree") stringByAppendingString:@" 1"], [MVWord(@"Text") stringByAppendingString:@" 0"]])] && [body.kind isEqual:[NSString stringWithFormat:@"JSON · %lu B", (unsigned long)[json[@"responseBody"] length]]], [NSString stringWithFormat:@"%@ | %@", modes, body.kind]);
  NSArray<NSString *> *opened = @[@"data", @"  user", @"    name: \"Grace\"", @"  items", @"    0", @"      price: 3", @"    1", @"      price: 7.5", @"token: \"•••\"", @"odd key: null"];
  MVCheck(@"tree: a short body opens whole, a row to a value, its keys in the order they came", [body.shown isEqual:lines(opened)], body.shown);
  [tree collapseItem:[tree itemAtRow:3]];
  NSString *closed = ((id<MVShowsWords>)[tree viewAtColumn:0 row:3 makeIfNecessary:YES]).shownWords;
  [tree collapseItem:[tree itemAtRow:0]];
  NSArray<NSString *> *left = @[[NSString stringWithFormat:@"data: { %@ }", MVFormat(@"%@ keys", @[@"2"])], @"token: \"•••\"", @"odd key: null"];
  MVCheck(@"tree: a closed row says what it holds", [closed isEqual:[NSString stringWithFormat:@"items: [ %@ ]", MVFormat(@"%@ items", @[@"2"])]] && [body.shown isEqual:lines(left)], [NSString stringWithFormat:@"%@ | %@", closed, body.shown]);
  [tree expandItem:nil expandChildren:YES];
  NSMutableArray<NSString *> *paths = [NSMutableArray arrayWithObject:body.path];
  for (NSNumber *row in @[@7, @9]) {
    [tree selectRowIndexes:[NSIndexSet indexSetWithIndex:row.unsignedIntegerValue] byExtendingSelection:NO];
    [MVFindControl(body, @"networkPath") performClick:nil];
    [paths addObject:[NSString stringWithFormat:@"%@ %@", body.path, copied()]];
  }
  MVCheck(@"body: the path of the row chosen stands at its foot, and a click copies it as a rule and an agent take it, or as it stands where they cannot", [paths isEqual:(@[@"$", @"$.data.items[1].price data.items[1].price", @"$[\"odd key\"] $[\"odd key\"]"])], [paths componentsJoinedByString:@" | "]);
}

/// What is looked for: marked and counted alike in the tree and the text, gone to one by one, a closed row opened.
static void checkFind(MVWindow *window, MVNetworkPane *pane, NSDictionary *json) {
  MVBodyView *body = answerOf(pane);
  NSOutlineView *tree = treeOf(pane);
  [tree collapseItem:[tree itemAtRow:0]];
  [tree deselectAll:nil];
  body.words = @"PRICE";
  NSMutableArray<NSString *> *went = [NSMutableArray array];
  for (int i = 0; i < 3; i++) {
    [went addObject:[NSString stringWithFormat:@"%@ %@", body.count, chosen(tree)]];
    if (!i) MVLook(window, @"request-tree-find");
    [MVFindControl(body, @"networkFindNext") performClick:nil];
  }
  NSArray *want = @[[place(1, 2) stringByAppendingString:@" price: 3"], [place(2, 2) stringByAppendingString:@" price: 7.5"], [place(1, 2) stringByAppendingString:@" price: 3"]];
  MVCheck(@"find: in the tree each place is counted and gone to in turn, round to the first, what it is in opened", [went isEqual:want], [went componentsJoinedByString:@" | "]);
  // the same request read again, its section left and chosen again, and a value come since
  [tree collapseItem:[tree itemAtRow:4]];
  NSString *before = [NSString stringWithFormat:@"%@ %@ %@ %@", body.count, body.path, body.words, body.shown];
  [pane show:@{@"op": @"network", @"detail": json}];
  [window pokeClick:@"networkHeaders"];
  MVPump(0.05);
  [window pokeClick:@"networkResponse"];
  MVPump(0.05);
  NSString *same = [NSString stringWithFormat:@"%@ %@ %@ %@", body.count, body.path, body.words, body.shown];
  [pane show:@{@"op": @"network", @"detail": with(json, [json[@"responseBody"] stringByReplacingOccurrencesOfString:@"\"odd key\"" withString:@"\"late\":1,\"odd key\""])}];
  NSString *told = [NSString stringWithFormat:@"%@ %@ %@ %@", body.count, body.path, body.words, [body.shown stringByReplacingOccurrencesOfString:@"late: 1\n" withString:@""]];
  MVCheck(@"body: read again, its section left and chosen again, and told with more in it, it keeps what was opened, chosen and looked for", [same isEqual:before] && [told isEqual:before] && [body.shown containsString:@"late: 1"], [NSString stringWithFormat:@"%@ || %@ || %@", before, same, told]);
  [pane show:@{@"op": @"network", @"detail": json}];
  NSString *inTree = body.count;
  [MVFindControl(body, @"networkText") performClick:nil];
  NSTextView *text = MVFindText(body, @"networkBodyText");
  NSString *inText = body.count;
  MVLook(window, @"request-text-find");
  BOOL set = [body.shown hasPrefix:@"{\n  \"data\": {\n    \"user\": {\n      \"name\": \"Grace\"\n    },"];
  // the text's own places: `price` stands on two lines, and the one gone to is the second
  text.selectedRange = [text.string rangeOfString:@"7.5"];
  NSString *path = body.path;
  [MVFindControl(body, @"networkTree") performClick:nil];
  MVCheck(@"find: the text has the same places as the tree, the one gone to with it, and the value its caret is in has its path", set && [inTree isEqual:place(2, 2)] && [inText isEqual:inTree] && [body.count isEqual:inTree] && [path isEqual:@"$.data.items[1].price"], [NSString stringWithFormat:@"%@ %@ %@ %@", inTree, inText, body.count, path]);
  body.words = @"nowhere";
  NSString *none = body.count;
  body.words = @"";
  MVCheck(@"find: words it has not are said not to be there, and none looked for says nothing", [none isEqual:MVWord(@"Not found")] && !body.count.length && !MVStands(MVFindControl(body, @"networkFindNext"), body), none);
}

/// A path finds the values it leads to, in the tree and in the text, as Copy Path writes it and as its line does.
static void checkPath(MVNetworkPane *pane) {
  MVBodyView *body = answerOf(pane);
  NSOutlineView *tree = treeOf(pane);
  body.words = @"$.data.items[*].price";
  NSMutableArray<NSString *> *went = [NSMutableArray array];
  for (int i = 0; i < 2; i++) {
    [went addObject:[NSString stringWithFormat:@"%@ %@", body.count, chosen(tree)]];
    [MVFindControl(body, @"networkFindNext") performClick:nil];
  }
  NSArray *want = @[[place(1, 2) stringByAppendingString:@" price: 3"], [place(2, 2) stringByAppendingString:@" price: 7.5"]];
  MVCheck(@"find: a path with * goes to each value it leads to", [went isEqual:want], [went componentsJoinedByString:@" | "]);
  went = [NSMutableArray array];
  for (NSString *path in @[@"data.items[1].price", @"$.data.items[1]", @"$[\"odd key\"]", @"$['odd key']", @"$.token", @"$.data.nowhere", @"$.data.items[7]", @"$.data."]) {
    body.words = path;
    [went addObject:[NSString stringWithFormat:@"%@ %@", body.count, [body.count isEqual:MVWord(@"Not found")] ? @"" : body.path]];
  }
  NSString *one = place(1, 1), *none = [MVWord(@"Not found") stringByAppendingString:@" "];
  want = @[[one stringByAppendingString:@" $.data.items[1].price"], [one stringByAppendingString:@" $.data.items[1]"], [one stringByAppendingString:@" $[\"odd key\"]"], [one stringByAppendingString:@" $[\"odd key\"]"], [one stringByAppendingString:@" $.token"], none, none, none];
  MVCheck(@"find: a path is taken with and without its $, a key in quotes too, and one that leads nowhere is not found", [went isEqual:want], [went componentsJoinedByString:@" | "]);
  body.words = @"$.token";
  MVCheck(@"find: a path to a hidden value finds its place, and shows no more of it", [chosen(tree) isEqual:@"token: \"•••\""], chosen(tree));
  body.words = @"$.data.items[1].price";
  [MVFindControl(body, @"networkText") performClick:nil];
  MVCheck(@"find: a path finds as much in the text", [body.count isEqual:one] && [body.path isEqual:@"$.data.items[1].price"], [NSString stringWithFormat:@"%@ %@", body.count, body.path]);
  [MVFindControl(body, @"networkTree") performClick:nil];
  body.words = @"";
}

/// The words the list was searched by stand in the find field of a body that has them, the first place in sight.
static void checkListWords(MVNetworkPane *pane, NSDictionary *json) {
  MVBodyView *body = answerOf(pane);
  NSArray *entries = [pane valueForKey:@"_entries"];
  NSMutableString *long1 = [NSMutableString stringWithString:@"{\"rows\":["];
  for (int i = 0; i < 180; i++) [long1 appendFormat:@"%d,", i];
  [long1 appendString:@"0],\"trace\":\"4bf92f\"}"];
  pane.filter.words = @"a.test 4BF9";
  // as the parent answers it: the first word in the address, the second in what came back
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": entries,
               @"sought": @{@"words": @"a.test 4BF9"},
               @"inside": @[@{}, @{@"7": @"got"}]}];
  [[pane valueForKey:@"_list"] selectKey:@"7"];
  [pane show:@{@"op": @"network", @"detail": with(json, long1)}];
  [pane.home layoutIfNeeded];
  NSOutlineView *tree = treeOf(pane);
  NSRange seen = [tree rowsInRect:tree.visibleRect];
  NSString *words = body.words, *count = body.count;
  BOOL sight = tree.selectedRow >= 0 && NSLocationInRange((NSUInteger)tree.selectedRow, seen);
  MVCheck(@"find: what the list was searched by is looked for in the body that has it, its first place in sight", [words isEqual:@"4BF9"] && [count isEqual:place(1, 1)] && sight && [chosen(tree) isEqual:@"trace: \"4bf92f\""], [NSString stringWithFormat:@"%@ %@ %@ row %ld of %@", words, count, chosen(tree), (long)tree.selectedRow, NSStringFromRange(seen)]);
  pane.filter.words = @"";
  NSString *cleared = body.words;
  body.words = @"trace";
  pane.filter.words = @"a.test";
  NSString *own = body.words;
  pane.filter.words = @"";
  MVCheck(@"find: with the list's search cleared the body's goes too, and a person's own words stay", !cleared.length && [own isEqual:@"trace"] && [body.words isEqual:own], [NSString stringWithFormat:@"%@, %@, %@", cleared, own, body.words]);
  body.words = @"";
}

/// What a row's menu offers of a value, and what each does.
static void checkValue(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVBodyView *body = answerOf(pane);
  NSOutlineView *tree = treeOf(pane);
  NSMenuItem * (^item)(NSInteger, NSString *) = ^NSMenuItem *(NSInteger row, NSString *title) {
    [tree selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)row] byExtendingSelection:NO];
    for (NSMenuItem *one in MVJsonTreeItems([tree.enclosingScrollView supplementalTargetForAction:NSSelectorFromString(@"copyValue:") sender:nil]))
      if ([one.title isEqual:MVWord(title)]) return one;
    return nil;
  };
  NSString * (^does)(NSInteger, NSString *) = ^NSString *(NSInteger row, NSString *title) {
    NSMenuItem *one = item(row, title);
    if (![(id<NSMenuItemValidation>)one.target validateMenuItem:one]) return one.toolTip;
    [NSApp sendAction:one.action to:one.target from:one];
    return copied();
  };
  NSArray *copies = @[does(2, @"Copy Value"), does(2, @"Copy Path"), does(2, @"Copy Key and Value"), does(4, @"Copy Key and Value"), does(9, @"Copy Path")];
  MVCheck(@"value: its menu copies it, its path, and it with its key; a path no rule can take is off, with why", [copies isEqual:(@[@"Grace", @"data.user.name", @"\"name\": \"Grace\"", @"{\"price\":3}", MVWord(@"A key on its way cannot stand in a path")])], [copies componentsJoinedByString:@" | "]);
  NSView *path = MVViewNamed(body, @"networkPath");
  [tree selectRowIndexes:[NSIndexSet indexSetWithIndex:2] byExtendingSelection:NO];
  BOOL said = path && MVStands(path, body);
  [tree deselectAll:nil];
  BOOL left = path && MVStands(path, body);
  MVCheck(@"value: its path stands at the foot while one is chosen, and no line of it with none", said && !left, [NSString stringWithFormat:@"chosen %d, none %d", said, left]);
  [sent removeAllObjects];
  NSString *hidden = does(8, @"Show Only Requests With This Value"), *whole = does(3, @"Show Only Requests With This Value");
  (void)does(5, @"Answer With Another Value…");
  NSDictionary *rule = @{@"op": @"control",
                         @"name": @"networkMockFrom",
                         @"id": @7,
                         @"path": @"data.items[0].price"};
  MVCheck(@"value: Answer With Another Value asks for a rule of that value alone", [sent.lastObject isEqual:rule], sent.lastObject.description);
  (void)does(2, @"Show Only Requests With This Value");
  NSString *words = pane.filter.words;
  pane.filter.words = @"";
  MVCheck(@"value: Show Only Requests With This Value searches the list for it, off for one that is hidden or holds others", [words isEqual:@"Grace"] && [hidden isEqual:MVWord(@"Its value is hidden")] && [whole isEqual:MVWord(@"It holds other values")], [NSString stringWithFormat:@"%@ | %@ | %@", words, hidden, whole]);
  body.words = @"";
}

/// Show Only Requests With This Value on a row of the tree: the words the list is then searched by.
static NSString *soughtBy(MVNetworkPane *pane, NSUInteger row) {
  NSOutlineView *tree = treeOf(pane);
  [tree selectRowIndexes:[NSIndexSet indexSetWithIndex:row] byExtendingSelection:NO];
  for (NSMenuItem *one in MVJsonTreeItems([tree.enclosingScrollView supplementalTargetForAction:NSSelectorFromString(@"copyValue:") sender:nil]))
    if ([one.title isEqual:MVWord(@"Show Only Requests With This Value")]) [NSApp sendAction:one.action to:one.target from:one];
  NSString *words = pane.filter.words;
  pane.filter.words = @"";
  return words;
}

/// A search looks in a body as it was sent: a value goes to it with its escapes as they stand there.
static void checkSought(MVNetworkPane *pane, NSDictionary *parts) {
  [pane show:@{@"op": @"network", @"detail": with(parts, @"{\"url\":\"https:\\/\\/a.test\\/x\",\"city\":\"\\u0130zmir\",\"no\":\"#1042\",\"none\":\"\",\"n\":1.50}")}];
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  for (NSUInteger row = 0; row < 5; row++) [words addObject:soughtBy(pane, row)];
  MVCheck(@"value: the list is searched for one as it was sent, and one like a request's number, or with nothing in it, by its quotes too", [words isEqual:(@[@"https:\\/\\/a.test\\/x", @"\\u0130zmir", @"\"#1042\"", @"\"\"", @"1.50"])], [words componentsJoinedByString:@" | "]);
}

/// A body as long as a capture keeps one, of `shape`: a list of many values, one text in one line, or many lines.
static NSString *longBody(NSString *shape, NSUInteger size) {
  BOOL list = [shape isEqual:@"list"], one = [shape isEqual:@"value"];
  NSMutableString *made = [NSMutableString stringWithString:list ? @"{\"items\":[" : one ? @"{\"note\":\""
                                                                                         : @""];
  NSDictionary<NSString *, NSString *> *pieces = @{@"list": @"{\"id\":%d,\"name\":\"item %d\",\"tags\":[\"a\",\"b\"]}", @"line": @"item %d of %d, güzel 漢字 👩‍👩‍👧 ", @"value": @"item %d of %d, güzel 漢字 👩‍👩‍👧 ", @"lines": @"a log's line of item %d of %d\n"};
  for (int i = 0; made.length < size - 80; i++) {
    if (list && i) [made appendString:@","];
    [made appendString:[pieces[shape] stringByReplacingOccurrencesOfString:@"%d" withString:@(i).stringValue]];
  }
  [made appendString:list ? @"]}" : one ? @"\"}"
                                        : @""];
  return made;
}

/// A long body, whatever it holds: opened and looked in within a hitch, as a tree and as its text; and every word over
/// it whole in the window at its least size, what is looked for in it too.
static void checkLoad(MVNetworkPane *pane, NSDictionary *json) {
  NSArray<NSString *> *found = MVNetworkCutIn(^(MVNetworkPane *fresh) {
    bodyOn(fresh, json).words = @"price";
  });
  MVCheck(@"body: how it is shown, what is looked for in it and how many there are stand whole in the window at its least size, in English and Turkish", !found.count, [found componentsJoinedByString:@" | "]);
  MVBodyView *body = answerOf(pane);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  double most = 0;
  for (NSArray *one in @[@[@"list", @64], @[@"list", @300], @[@"list", @1024], @[@"list", @4096], @[@"value", @4096], @[@"line", @4096], @[@"lines", @4096]]) {
    NSString *made = longBody(one[0], [one[1] unsignedIntegerValue] * 1024);
    for (NSString *mode in @[@"networkTree", @"networkText"]) {
      [pane show:@{@"op": @"network", @"detail": with(json, @"{\"short\":1}")}];
      [MVFindControl(body, mode) performClick:nil];
      NSDictionary *large = with(json, made);
      double steps[4] = {0};
      steps[0] = MVNetworkTimed(pane.home, ^{
        [pane show:@{@"op": @"network", @"detail": large}];
      });
      steps[1] = MVNetworkTimed(pane.home, ^{
        body.words = @"777";
      });
      // a letter every value holds: the most a search marks
      steps[2] = MVNetworkTimed(pane.home, ^{
        body.words = @"e";
      });
      steps[3] = MVNetworkTimed(pane.home, ^{
        [body find:NSTextFinderActionPreviousMatch];
      });
      for (int i = 0; i < 4; i++) most = MAX(most, steps[i] / ([one[1] doubleValue] > 1024 ? 250 : 100));
      [said addObject:[NSString stringWithFormat:@"%@ kB %@ %@: opened in %.1f ms, one value found in %.1f, a letter in every value in %.1f, its last in %.1f", one[1], one[0], mode, steps[0], steps[1], steps[2], steps[3]]];
      body.words = @"";
    }
  }
  // the last was no JSON, and has no tree to choose
  [pane show:@{@"op": @"network", @"detail": with(json, @"{\"short\":1}")}];
  [MVFindControl(body, @"networkTree") performClick:nil];
  MVJudgeTime(@"speed: a body of up to a megabyte opens as a tree and as its text, and is looked in, each within a hitch of 100 ms, and one of 4 MB, in one value, one line or many, within 250", most < 1, [said componentsJoinedByString:@"; "]);
}

/// A photo as a phone takes one, of `wide` pixels, as base64: noise, so that it stays as long as a photo does.
static NSString *photo(int wide) {
  int high = wide * 3 / 4;
  NSMutableData *dots = [NSMutableData dataWithLength:(NSUInteger)(wide * high * 4)];
  arc4random_buf(dots.mutableBytes, dots.length);
  uint8_t *dot = dots.mutableBytes;
  NSBitmapImageRep *made = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:&dot pixelsWide:wide pixelsHigh:high bitsPerSample:8 samplesPerPixel:3 hasAlpha:NO isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:wide * 4 bitsPerPixel:32];
  return [[made representationUsingType:NSBitmapImageFileTypeJPEG properties:@{NSImageCompressionFactor: @0.3}] base64EncodedStringWithOptions:0];
}

/// A picture in place of a text: drawn, named by what its bytes are; one not kept, or that does not draw, says why.
static void checkPicture(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  NSString *dot = @"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  NSMutableDictionary *drawn = [parts mutableCopy];
  [drawn removeObjectForKey:@"responseBody"];
  drawn[@"responseImage"] = dot;
  drawn[@"responseBodySize"] = @68;
  drawn[@"responseHeaders"] = @[@{@"name": @"Content-Type", @"value": @"image/png"}];
  [pane show:@{@"op": @"network", @"detail": drawn}];
  MVPump(0.1);
  MVBodyView *body = answerOf(pane);
  MVBodyPicture *picture = (MVBodyPicture *)MVViewNamed(body, @"networkPicture");
  MVLook(window, @"request-picture");
  MVCheck(@"picture: one a capture kept stands in place of the text, named by what its bytes are and its size", MVStands(picture, body) && picture.image && treeOf(pane).hiddenOrHasHiddenAncestor && [body.kind isEqual:@"PNG · 1 × 1 · 68 B"], body.kind);
  // laid out before the card has its size
  MVBodyView *bare = [MVBodyView new];
  [bare showParts:drawn of:@{}];
  bare.needsLayout = YES;
  [bare layoutSubtreeIfNeeded];
  NSRect none = MVViewNamed(bare, @"networkPicture").frame;
  MVCheck(@"picture: with no room for it, it has a place all the same", fabs(NSMinX(none)) < 1000 && fabs(NSMinY(none)) < 1000, NSStringFromRect(none));
  MVBodyPicture *alone = [MVBodyPicture new];
  BOOL gif = [alone showBase64:@"R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"] && [alone.said isEqual:@"GIF · 1 × 1"];
  BOOL junk = ![alone showBase64:@"bm90IGEgcGljdHVyZQ=="] && !alone.image && !alone.said.length;
  MVCheck(@"picture: another kind is named by its bytes, and bytes that are no picture draw nothing", gif && junk, alone.said);
  // a large one is decoded out of the pass that shows it, the one before it gone at once, and one shown since stays
  NSString *large = photo(1200);
  drawn[@"responseImage"] = large;
  drawn[@"responseBodySize"] = @(large.length * 3 / 4);
  [pane show:@{@"op": @"network", @"detail": drawn}];
  BOOL named = !picture.image && [body.kind hasPrefix:@"JPEG · 1200 × 900 · "];
  MVPumpUntil(5, ^{ return (BOOL)(picture.image != nil); });
  BOOL came = picture.image != nil && !picture.hidden;
  [alone showBase64:large];
  [alone showBase64:dot];
  MVPump(0.5);
  MVCheck(@"picture: a photo's kind and size stand at once, the photo as soon as it is decoded, never over one shown after it", named && came && alone.image.size.width == 1, [NSString stringWithFormat:@"%@ | %d %d %@", body.kind, named, came, alone.image]);
  drawn[@"responseImage"] = @"bm90IGEgcGljdHVyZQ==";
  drawn[@"responseBodySize"] = @68;
  [pane show:@{@"op": @"network", @"detail": drawn}];
  NSString *junked = body.shown;
  [drawn removeObjectForKey:@"responseImage"];
  drawn[@"responseBodySize"] = @(5 * 1000 * 1000);
  [pane show:@{@"op": @"network", @"detail": drawn}];
  [pane.home layoutIfNeeded];
  NSString *want = MVFormat(@"A picture of %@, not kept whole: one of 4 MB or less is kept to be shown here", @[@"5.0 MB"]);
  MVCheck(@"picture: one past what a capture keeps whole, or that does not draw, says so in its place", picture.hidden && [body.shown isEqual:want] && [junked hasPrefix:MVFormat(@"A picture of %@", @[@"68 B"])], body.shown);
  NSMutableArray<NSString *> *found = [NSMutableArray arrayWithArray:MVNetworkCutIn(^(MVNetworkPane *fresh) {
                                                        bodyOn(fresh, drawn);
                                                      })];
  drawn[@"responseImage"] = dot;
  drawn[@"responseBodySize"] = @68;
  [found addObjectsFromArray:MVNetworkCutIn(^(MVNetworkPane *fresh) {
           bodyOn(fresh, drawn);
         })];
  MVCheck(@"picture: what is said of one, drawn or not kept, stands whole in the window at its least size, in English and Turkish", !found.count, [found componentsJoinedByString:@" | "]);
}

/// A body kept in part says how much of it shows, by its size, and Copy says how much it copied. One with a line too long
/// to set out in time says so as its text, which ends there: its tree, its search and Copy have the whole of it.
static void checkPart(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  NSMutableDictionary *cut = [with(parts, @"{\"items\":[{\"price\":3},{\"pri") mutableCopy];
  cut[@"responseBodySize"] = @9000000;
  cut[@"responseBodyKept"] = @4194304;
  [pane show:@{@"op": @"network", @"detail": cut}];
  MVPump(0.1);
  MVBodyView *body = answerOf(pane);
  MVLook(window, @"request-part");
  NSString *first = MVFormat(@"first %@ shown", @[@"4.2 MB"]);
  MVCheck(@"part: a body kept in part says how much beside its size, as a JSON cut there reads as broken", [body.kind isEqual:[@[MVWord(@"Text"), @"9.0 MB", first] componentsJoinedByString:@" · "]], body.kind);
  NSButton *copy = (NSButton *)MVFindControl(body, @"networkCopyBody");
  [copy performClick:nil];
  MVCheck(@"part: Copy Body copies what was kept, and says that it is a part", [copy.title isEqual:@"Copy Body"] && [copied() isEqual:cut[@"responseBody"]] && [MVToastOf(pane.home).words isEqual:MVFormat(@"Only the first %@ was copied", @[@"4.2 MB"])], [NSString stringWithFormat:@"%@ | %@", copied(), MVToastOf(pane.home).words]);
  NSArray<NSString *> *lost = MVNetworkCutIn(^(MVNetworkPane *fresh) {
    bodyOn(fresh, cut);
  });
  MVCheck(@"part: what it says stands whole in the window at its least size, in English and Turkish", !lost.count, [lost componentsJoinedByString:@" | "]);
  NSString *line = [@"" stringByPaddingToLength:600000 withString:@"xy" startingAtIndex:0], *whole = [NSString stringWithFormat:@"{\"pad\":\"%@\",\"last\":41}", line];
  [pane show:@{@"op": @"network", @"detail": with(parts, whole)}];
  BOOL tree = [body.shown containsString:@"41"] && ![body.kind containsString:@"524"];
  body.words = @"41";
  NSString *count = body.count;
  [MVFindControl(body, @"networkText") performClick:nil];
  [body find:NSTextFinderActionNextMatch];
  MVPump(0.1);
  BOOL text = [body.kind hasSuffix:MVFormat(@"first %@ shown", @[@"524 KB"])] && [body.count isEqual:count];
  [copy performClick:nil];
  BOOL all = [copied() isEqual:whole] && [MVToastOf(pane.home).words isEqual:MVWord(@"Copied")];
  body.words = @"";
  [MVFindControl(body, @"networkTree") performClick:nil];
  MVCheck(@"part: a value in too long a line ends the text there, which says so; the tree, the search and Copy have all of it", tree && text && all && ![body.kind containsString:@"524"], [NSString stringWithFormat:@"%d %d %d | %@ | %@ | %@", tree, text, all, body.kind, count, body.count]);
}

void MVCheckNetworkBody(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  void (^sends)(NSDictionary *) = pane.onSend;
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
    if (sends) sends(message);
  };
  NSDictionary *json = with(parts, @"{\"data\":{\"user\":{\"name\":\"Grace\"},\"items\":[{\"price\":3},{\"price\":7.5}]},\"token\":\"•••\",\"odd key\":null}");
  [pane show:@{@"op": @"network", @"detail": json}];
  [window pokeClick:@"networkResponse"];
  MVPump(0.1);
  checkTree(window, pane, json);
  checkFind(window, pane, json);
  checkPath(pane);
  checkListWords(pane, json);
  [pane show:@{@"op": @"network", @"detail": json}];
  checkValue(pane, sent);
  checkSought(pane, parts);
  checkLoad(pane, json);
  checkPicture(window, pane, parts);
  checkPart(window, pane, parts);
  MVCheckNetworkForms(pane, parts);
  [pane show:@{@"op": @"network", @"detail": parts}];
  pane.onSend = sends;
}
