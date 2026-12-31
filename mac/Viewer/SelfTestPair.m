// Two devices at once: two windows side by side or in a row, and two in the hub's room, each with its own bar.
#import "HubParts.h"
#import "SelfTest.h"
#import "Window.h"
#import "WindowParts.h"
#import "Words.h"

/// w27 and w28: two devices in the hub's room, its bar on the second and its sidebar on the first, neither picture named,
/// and a touch that failed on one said nowhere.
static void checkRoomPair(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[@{@"id": @"a", @"serial": @"a", @"kind": @"emulator", @"state": @"running", @"name": @"First"},
                            @{@"id": @"b", @"serial": @"b", @"kind": @"simulator", @"state": @"running", @"name": @"Second"}]}];
  [hub choose:@"a"];
  [hub pairWith:@{@"id": @"b"}];
  MVWindow *one = [[MVWindow alloc] initInRoom:hub.room], *two = [[MVWindow alloc] initInRoom:hub.room];
  one.behind = two.behind = YES;
  // as the parent attaches a pair: each side said in its look
  [one configure:@{@"title": @"First",
                   @"stage": @"a",
                   @"look": @{@"pair": @"left"}}];
  [two configure:@{@"title": @"Second",
                   @"stage": @"b",
                   @"look": @{@"pair": @"right"}}];
  MVList *list = [hub valueForKey:@"_list"];
  MVCheck(@"room pair: the sidebar chooses the device whose bar is up", [list.selected.key isEqual:@"b"], list.selected.key);
  [one setPair:@{@"both": @YES,
                 @"with": @"Second"}];
  [two setPair:@{@"both": @YES,
                 @"with": @"First",
                 @"failing": @"No Add here"}];
  NSTextField *first = [one valueForKey:@"_sideName"], *second = [two valueForKey:@"_sideName"];
  MVCheck(@"room pair: each picture says whose it is and where a touch goes", !first.hidden && [first.stringValue isEqual:@"First · To both"], first.stringValue);
  MVCheck(@"room pair: a touch that failed on one says why under it, in its colour, though the bar is the other's", !second.hidden && [second.stringValue isEqual:@"Second · No Add here"] && ![second.textColor isEqual:first.textColor], second.stringValue);
  // a failure is no recording: its symbol, and the ring around its device, are its own
  [one setRecording:YES];
  CAShapeLayer *recording = [[one valueForKey:@"_frame"] valueForKey:@"_ring"], *failed = [[two valueForKey:@"_frame"] valueForKey:@"_ring"];
  MVCheck(@"room pair: a failure's symbol and ring are not a recording's", two.line.tone == MVToneFailed && ![MVToneSymbol(MVToneFailed) isEqual:MVToneSymbol(one.line.tone)] && !CGColorEqualToColor(recording.strokeColor, failed.strokeColor), [NSString stringWithFormat:@"%@ | %@", recording.strokeColor, failed.strokeColor]);
  [one setRecording:NO];
  [one leave];
  [two showSide];
  MVCheck(@"room pair: a device alone says nothing of a side", second.hidden, nil);
  [two leave];
}

static void checkPair(void) {
  MVStatusLine *line = [MVStatusLine new];
  line.name = @"Phone";
  line.state = @"Live";
  MVCheck(@"pair: a window alone says nothing of one", ![line.stringValue containsString:@"To both"], line.stringValue);
  line.both = YES;
  line.pairing = @"To both";
  MVCheck(@"pair: a window says where a touch goes", [line.stringValue containsString:@"To both"], line.stringValue);
  line.failing = @"No Add here";
  MVCheck(@"pair: what failed stands in its place", [line.stringValue containsString:@"No Add here"] && ![line.stringValue containsString:@"To both"], line.stringValue);
  line.failing = nil;
  MVCheck(@"pair: a touch that lands clears it", [line.stringValue containsString:@"To both"], line.stringValue);
  MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 600) target:NSNull.null];
  MVCheck(@"pair: a journey is measured from the pane the others are", MVFindControl(pane, @"journey") != nil, nil);
  NSRect room = NSMakeRect(0, 0, 1512, 900);
  NSPoint left = MVBesideOrigin(room, NSMakeSize(640, 800), YES), right = MVBesideOrigin(room, NSMakeSize(700, 600), NO);
  MVCheck(@"pair: two windows stand either side of the middle", left.x + 640 < 756 && right.x > 756, nil);
  MVCheck(@"pair: their tops are level", left.y + 800 == right.y + 600, nil);
  MVCheck(@"pair: a wide window stays on the screen", MVBesideOrigin(room, NSMakeSize(900, 600), YES).x == 0, nil);
  NSPoint first = MVRowOrigin(room, NSMakeSize(360, 780), 1, 4), last = MVRowOrigin(room, NSMakeSize(360, 780), 4, 4);
  MVCheck(@"side by side: four windows stand in a row, the first at the left and the last at the right, their tops level", first.x < 378 && last.x >= 1134 && last.x + 360 <= 1512 && first.y == last.y, nil);
  MVCheck(@"side by side: a window wider than its place stays on the screen", MVRowOrigin(room, NSMakeSize(900, 600), 4, 4).x + 900 <= 1512, nil);
}

void MVCheckPairs(void) {
  checkRoomPair();
  checkPair();
}
