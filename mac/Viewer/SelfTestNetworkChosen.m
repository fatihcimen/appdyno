// The row chosen has one look in each list of the Network window: a neutral ground, and the app's own accent with white
// words while the keyboard is in the list. A list of the sidebar and the rules has it as a pill, a table from edge to
// edge.
#import "NetworkSources.h"
#import "SelfTest.h"
#import "SelfTestChosen.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"

/// The field under a view whose words hold these.
static NSTextField *_Nullable fieldOf(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue containsString:words]) return (NSTextField *)view;
  for (NSView *part in view.subviews) {
    NSTextField *found = fieldOf(part, words);
    if (found) return found;
  }
  return nil;
}

void MVCheckNetworkChosen(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSString *weights = nil;
  for (NSAppearanceName name in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    MVNetworkPane *pane = [MVNetworkPane new];
    pane.onSend = ^(__unused NSDictionary *message) {
    };
    [pane openWindow:YES];
    [pane.home setContentSize:NSMakeSize(1280, 700)];
    pane.home.appearance = [NSAppearance appearanceNamed:name];
    NSMutableDictionary *m = [MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5)]) mutableCopy];
    m[@"rules"] = @[@{@"id": @"r1",
                      @"rule": @"a.test/ok status=503",
                      @"hits": @2,
                      @"form": @{@"does": @"answer",
                                 @"host": @"a.test",
                                 @"path": @"/ok",
                                 @"status": @503}}];
    [pane show:m];
    MVPump(0.05);
    MVNetworkTable *list = [pane valueForKey:@"_list"];
    MVChosenLook(((MVNetworkSources *)[pane valueForKey:@"_sources"]).tableView, @"sidebar", YES, wrong);
    MVChosenLook(list.tableView, @"requests", NO, wrong);
    [list selectKey:@"1"];
    NSString *body = @"{\"id\":1,\"name\":\"Ada\"}";
    [pane show:@{@"op": @"network",
                 @"detail": @{@"id": @1,
                              @"lines": @[],
                              @"request": MVNetworkRequest(1, @"GET", @"https://a.test/ok", 200, 5),
                              @"kept": @YES,
                              @"requestHeaders": @[],
                              @"responseHeaders": @[],
                              @"responseBody": body,
                              @"responseBodySize": @(body.length)}}];
    MVNetworkChooseTab([pane valueForKey:@"_detailView"], @"networkResponse");
    MVPump(0.05);
    MVChosenLook((NSTableView *)MVViewNamed([pane valueForKey:@"_detailView"], @"networkTreeRows"), @"tree", NO, wrong);
    [pane openRules];
    NSTableView *rules = [pane.rules valueForKey:@"_table"];
    MVChosenLook(rules, @"rules", YES, wrong);
    NSTextField *says = fieldOf([rules viewAtColumn:0 row:0 makeIfNecessary:YES], @"/ok");
    NSFont *chosen = says.font;
    [rules deselectAll:nil];
    weights = [NSString stringWithFormat:@"%@, then %@", chosen.fontName, says.font.fontName];
    if (![chosen isEqual:[NSFont systemFontOfSize:13 weight:NSFontWeightSemibold]] || ![says.font isEqual:[NSFont systemFontOfSize:13 weight:NSFontWeightRegular]]) [wrong addObject:weights];
    [pane leaveHome];
  }
  MVCheck(@"chosen: the row chosen in the sidebar, the requests, a body's tree and the rules has one ground, neutral, and the app's accent with the keyboard in the list, its words read on both, in light and dark", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}
