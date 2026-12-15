// The Flow pane's Export menu: there once a flow is saved and not while one records; its YAML asked for in a save panel
// and written by the agent's own export, and the line that runs it in CI asked of the parent, in Turkish as in English.
#import "FlowPane.h"
#import "Place.h"
#import "Poke.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// A saved flow, or one recording, as the parent says it.
static NSDictionary *flowSaid(BOOL on) {
  return on ? @{@"on": @YES,
                @"starting": @NO,
                @"lines": @[],
                @"look": @[]}
            : @{@"on": @NO,
                @"starting": @NO,
                @"file": @"/x/a b.flow",
                @"lines": @[],
                @"look": @[]};
}

static void checkExport(MVWindow *window) {
  MVFlowPane *pane = window.inspector.flow;
  NSButton *menu = MVFindControl(pane, @"flowExport");
  [window showFlow:flowSaid(YES)];
  BOOL recording = menu.hidden;
  [window showFlow:flowSaid(NO)];
  [window.nsWindow layoutIfNeeded];
  NSView *reveal = MVFindControl(pane, @"flowReveal");
  MVCheck(@"flow: Export stands beside Show in Finder once a flow is saved, and not while one records", recording && !menu.hidden && NSMaxX(menu.frame) <= NSMinX(reveal.frame) && [menu.accessibilityLabel isEqual:MVWord(@"Export")] && NSWidth(menu.frame) >= 20 && NSHeight(menu.frame) >= 20, [NSString stringWithFormat:@"%d %@ %@", recording, NSStringFromRect(menu.frame), NSStringFromRect(reveal.frame)]);
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  MVClickControl(window.nsWindow, menu, @"flowExport");
  MVPumpUntil(1, ^BOOL {
    return [MVLastOpened() isEqual:@"export menu"];
  });
  MVCheck(@"flow: a real click on Export opens its menu, which a window kept behind opens not", [MVLastOpened() isEqual:@"export menu"], MVLastOpened());
  // an item chosen as a click on it chooses it: a posted click would open the menu on the screen
  NSInteger yaml = [menu.menu indexOfItemWithRepresentedObject:@"flowExportYaml"], ci = [menu.menu indexOfItemWithRepresentedObject:@"flowCopyCI"];
  [menu.menu performActionForItemAtIndex:yaml];
  MVCheck(@"flow: Export as Maestro YAML… asks for a file in a save panel, which a window kept behind opens not", [MVLastOpened() isEqual:@"save panel"] && !sent.count && [[menu.menu itemAtIndex:yaml].title isEqual:MVWord(@"Export as Maestro YAML…")], sent.description);
  [pane exportTo:@"/y/a b.yaml"];
  MVCheck(@"flow: the file chosen is written by the agent's own export, the parent's", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"exportFlow", @"file": @"/x/a b.flow", @"to": @"/y/a b.yaml"}], [sent.lastObject description]);
  [menu.menu performActionForItemAtIndex:ci];
  MVCheck(@"flow: Copy CI Command asks the parent for the line that runs the flow in CI", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"copyFlowCI", @"file": @"/x/a b.flow"}] && [[menu.menu itemAtIndex:ci].title isEqual:MVWord(@"Copy CI Command")], [sent.lastObject description]);
  MVTapEmits(nil);
}

void MVCheckFlowExport(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"export",
                        @"look": @{@"controls": @[@"home"]}}];
    [window showPane:MVPaneFlow];
    checkExport(window);
    [window showFlow:@{@"on": @NO,
                       @"starting": @NO,
                       @"lines": @[]}];
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
}
