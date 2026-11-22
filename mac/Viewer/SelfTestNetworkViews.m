// The Network pane's views beside a request's text, each checked in a window kept behind.
#import "NetworkCard.h"
#import "Place.h"
#import "SelfTest.h"
#import "Viewer.h"
#import "WindowParts.h"
#import "Words.h"

/// Whether two parts of a whole are the same, to what a pixel shows.
static BOOL near(NSNumber *a, double b) {
  return fabs(a.doubleValue - b) < 0.001;
}

static NSString *plain(NSString *text) {
  return [text stringByReplacingOccurrencesOfString:@"\u00A0" withString:@" "];
}

/// The phases a row each, where each began on one scale; a handshake within its connection, at its end.
static void checkWaterfall(MVNetworkDetailView *card) {
  MVWaterfall *fall = [card valueForKey:@"_fall"];
  NSArray<NSArray<NSNumber *> *> *spans = fall.spans;
  // DNS 1, Connect 2, no TLS, Wait 5, Receive 1250: each from where the one before ended
  MVCheck(@"waterfall: each phase stands a row of its own, from where the one before ended, on one scale", spans.count == 4 && near(spans[1][0], 1 / 1258.0) && near(spans[2][0], 3 / 1258.0) && near(spans[3][0], 8 / 1258.0) && near(spans[3][1], 1250 / 1258.0) && MVStands(fall, card) && NSHeight(fall.frame) >= 4 * 12 - 0.5, spans.description);
  MVWaterfall *alone = [MVWaterfall new];
  [alone showTimings:@{@"dns": @10,
                       @"connect": @40,
                       @"tls": @30,
                       @"wait": @20,
                       @"receive": @30}];
  spans = alone.spans;
  MVCheck(@"waterfall: a handshake measured within its connection stands at its end, and the wait follows the connection", spans.count == 5 && near(spans[1][0], 0.1) && near(spans[1][1], 0.4) && near(spans[2][0], 0.2) && near(spans[2][1], 0.3) && near(spans[3][0], 0.5) && near(spans[4][0], 0.7), spans.description);
  [alone showTimings:@{@"connect": @5,
                       @"tls": @30,
                       @"wait": @15}];
  spans = alone.spans;
  MVCheck(@"waterfall: one longer than its connection was measured apart, and follows it", spans.count == 3 && near(spans[1][0], 0.1) && near(spans[2][0], 0.7), spans.description);
  [alone showTimings:@{@"dns": @-1,
                       @"connect": @-1,
                       @"tls": @-1,
                       @"wait": @20,
                       @"receive": @5,
                       @"reused": @YES}];
  MVCheck(@"waterfall: a connection there already has the wait and what came, and no row for what it did not make", alone.spans.count == 2 && [plain(alone.said) isEqual:@"Wait 20 ms  Receive 5 ms"] && alone.intrinsicContentSize.height == 24, alone.said);
  [alone showTimings:@{@"cache": @YES,
                       @"wait": @1}];
  MVCheck(@"waterfall: one from the cache says so in its place", alone.shown && [alone.said isEqual:MVWord(@"From the cache")] && !alone.spans.count, alone.said);
  [alone showTimings:nil];
  MVCheck(@"waterfall: none measured shows nothing", !alone.shown && !alone.said.length, alone.said);
}

void MVCheckNetworkViews(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  [pane show:@{@"op": @"network", @"detail": parts}];
  MVLook(window, @"request-waterfall");
  checkWaterfall(card);
}
