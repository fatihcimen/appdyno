// What the Network window lists and what may be done with it, by where it came from: a capture that runs, one this window
// stopped and kept, one that ended with nothing kept, and a HAR file opened over any of them. Each says its own, and no
// word of one stands over another's list.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "Words.h"

static NSArray<NSDictionary *> *listed(void) {
  return @[MVNetworkRequest(7, @"GET", @"https://a.test/x", 200, 3), MVNetworkRequest(8, @"POST", @"https://b.test/pay", 500, 9)];
}

/// A capture of those requests begun and ended, kept past its stop or not.
static void ended(MVNetworkPane *pane, BOOL kept) {
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": listed()}];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"kept": @(kept),
               @"bodies": @(kept),
               @"ways": @[@"probe"],
               @"entries": listed(),
               @"total": @2}];
}

static NSString *_Nullable whyOf(MVNetworkPane *pane, NSString *name) {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:name action:NULL keyEquivalent:@""];
  item.identifier = name;
  return [(id<NSMenuItemValidation>)pane validateMenuItem:item] ? nil : item.toolTip ?
                                                                                     : @"";
}

/// A capture this window stopped is whole: its requests copy as code, and what asks for one that runs says so.
static void checkKept(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  ended(pane, YES);
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"POST /pay");
  MVPump(0.1);
  [sent removeAllObjects];
  for (NSString *name in @[@"networkCurl", @"networkFetch", @"networkUrlSession"]) [pane act:name on:@"8"];
  NSString *needs = MVWord(@"This needs a capture that runs");
  BOOL off = YES;
  for (NSString *name in @[@"networkMockFrom", @"networkRepeat", @"networkEditRepeat", @"networkHoldFrom"]) off = off && [whyOf(pane, name) isEqual:needs];
  NSButton *actions = MVFindControl(pane, @"networkActions");
  MVCheck(@"source: a capture this window stopped copies its requests as code, and what needs one that runs is off, saying so", [[sent valueForKey:@"name"] isEqual:(@[@"networkCurl", @"networkFetch", @"networkUrlSession"])] && off, [NSString stringWithFormat:@"%@ | %@", [sent valueForKey:@"name"], whyOf(pane, @"networkMockFrom")]);
  MVCheck(@"source: its note and its Actions say what it still does, and claim nothing it does as lost", [pane.note hasPrefix:MVWord(@"The capture has ended, and this window keeps it: read, copy and save its requests until another starts.")] && [actions.toolTip isEqual:MVWord(@"The capture ended: copying still works; mocking, pausing and repeating need one that runs")], [NSString stringWithFormat:@"%@ | %@", pane.note, actions.toolTip]);
  // a capture an agent stopped is not kept: nothing of it is copied but its address
  ended(pane, NO);
  MVCheck(@"source: one that was not kept copies an address alone, and says why", [whyOf(pane, @"networkCurl") isEqual:needs] && !whyOf(pane, @"networkCopyUrl"), whyOf(pane, @"networkCurl"));
}

/// A HAR over a capture that ended: the window is the file's, by its name, and says nothing of the capture under it.
static void checkOver(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  ended(pane, NO);
  NSString *title = pane.home.title, *under = pane.home.subtitle;
  [pane show:@{@"op": @"network",
               @"har": @"shop.har",
               @"entries": listed()}];
  NSButton *shut = MVFindControl(MVNetworkTop(pane), @"networkHarClose"), *go = [pane valueForKey:@"_go"], *more = [pane valueForKey:@"_more"];
  NSTextField *state = [pane valueForKey:@"_state"];
  MVCheck(@"source: a HAR's window goes by its file, and says it is one", [pane.home.title isEqual:@"shop.har"] && [pane.home.subtitle isEqual:MVWord(@"HAR file")], [NSString stringWithFormat:@"%@ | %@", pane.home.title, pane.home.subtitle]);
  MVCheck(@"source: no word of the capture under it stands over the file's requests", !pane.note.length && [more.toolTip isEqual:MVWord(@"More")] && [state.stringValue isEqual:MVFormat(@"%@ requests", @[@"2"])], [NSString stringWithFormat:@"%@ | %@ | %@", pane.note, more.toolTip, state.stringValue]);
  MVCheck(@"source: it is closed by a button that says what it closes, and is not the window's main one", MVStands(shut, MVNetworkTop(pane)) && [shut.title isEqual:MVWord(@"Close HAR")] && ((MVAccentButton *)shut).quiet && go.hidden, [NSString stringWithFormat:@"%@ | %d", shut.title, go.hidden]);
  NSString *readOnly = MVWord(@"A HAR file is read only: its addresses can be copied, and nothing is mocked or sent again from it");
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"POST /pay");
  MVPump(0.1);
  NSButton *actions = MVFindControl(pane, @"networkActions");
  MVCheck(@"source: what a file does not take says so in each item, and Copy Address is offered as it says", [actions.toolTip isEqual:readOnly] && [whyOf(pane, @"networkCurl") isEqual:readOnly] && [whyOf(pane, @"networkRepeat") isEqual:readOnly] && !whyOf(pane, @"networkCopyUrl"), [NSString stringWithFormat:@"%@ | %@", actions.toolTip, whyOf(pane, @"networkCurl")]);
  [sent removeAllObjects];
  [shut performClick:nil];
  MVCheck(@"source: Close HAR asks for the capture's list back", [sent.firstObject isEqual:@{@"op": @"control",
                                                                                             @"name": @"networkHar"}],
          sent.description);
  ended(pane, NO);
  MVCheck(@"source: closed, the window is the device's again", [pane.home.title isEqual:title] && [pane.home.subtitle isEqual:under] && shut.isHiddenOrHasHiddenAncestor && !go.hidden, pane.home.title);
}

void MVCheckNetworkSource(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkKept(pane, sent);
  checkOver(pane, sent);
}
