// Help opened from a pane of a device's Inspector: what the pane left open is for leads it.
#import "HubHelpParts.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

static void wordsUnder(NSView *view, NSMutableArray<NSString *> *into) {
  if ([view isKindOfClass:NSTextField.class]) [into addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) wordsUnder(sub, into);
}

/// Help began with what appdyno is, whatever a person had open as they asked for it: the pane they left leads it, with
/// what it is for and one thing to ask of it.
void MVCheckHelpOfOpen(MVHub *hub) {
  MVWindow *window = [[MVWindow alloc] initInRoom:hub.room];
  [window configure:@{@"title": @"Another Simulator",
                      @"look": @{}}];
  [window useToolbar];
  // the app a check before this one saw in front, which a prompt would name
  NSString *kept = MVFrontApp(), *keptId = MVFrontAppId();
  MVNoteFrontApp(nil, nil);
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVChooseHubRowForSetUp(hub, @"Another Simulator");
    MVPump(0.3);
    [hub.holder showPane:MVPaneNetwork];
    MVPump(0.1);
    [hub openHelp:nil];
    MVPump(0.3);
    MVHelpPane *help = (MVHelpPane *)hub.placeShown;
    NSView *open = MVViewNamed(help, @"helpOpen"), *prompts = MVFindControl(help, @"copyPrompt:0");
    NSMutableArray<NSString *> *read = [NSMutableArray array];
    if (open) wordsUnder(open, read);
    NSString *words = [read componentsJoinedByString:@"\n"];
    NSString *asked = MVFormat(@"%@, list the requests that failed %@ and what each was answered.", @[MVFormat(@"On %@", @[@"Another Simulator"]), MVWord(@"in my app")]);
    BOOL first = open && prompts && NSMinY([open convertRect:open.bounds toView:nil]) > NSMaxY([prompts convertRect:prompts.bounds toView:nil]);
    MVCheck([NSString stringWithFormat:@"help: the pane left open leads it, with what it is for and a thing to ask, in %@", turkish.boolValue ? @"Turkish" : @"English"], first && !open.hidden && [words containsString:MVWord(@"Network")] && [words containsString:MVWord(@"The app's requests as it makes them. Where this device cannot show them, it says what it needs.")] && [words containsString:asked], words);
    [hub pokeClick:@"copyPrompt:open"];
    MVPump(0.1);
    MVCheckRowClick(@"help: and its thing to ask is copied as it is read", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:asked], nil);
  }
  MVTestTurkish(NO);
  [window leave];
  MVNoteFrontApp(kept, keptId);
  // another page is no pane: Help says nothing of one left before it
  MVChooseHubRowForSetUp(hub, @"Goals");
  MVPump(0.3);
  [hub openHelp:nil];
  MVPump(0.3);
  MVCheck(@"help: opened from another page it leads with no pane", MVViewNamed(hub.placeShown, @"helpOpen").hiddenOrHasHiddenAncestor, nil);
  NSMutableArray<NSString *> *unsaid = [NSMutableArray array];
  for (NSInteger pane = 0; pane < MVPanes; pane++)
    if ([MVHelpMeanings() indexOfObjectPassingTest:^BOOL(NSArray<NSString *> *pair, __unused NSUInteger at, __unused BOOL *stop) {
          return [pair.firstObject isEqual:MVWord(MVPaneTitle(pane))];
        }] == NSNotFound) [unsaid addObject:MVPaneTitle(pane)];
  MVCheck(@"help: says what each of the Inspector's panes is for", !unsaid.count, [unsaid componentsJoinedByString:@", "]);
}
