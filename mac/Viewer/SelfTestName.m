// The name over the Inspector, which opens a menu of its tabs by name: seven symbols say little to a new person, and the
// window's bar lies over it.
#import "InspectorName.h"
#import "PaneName.h"
#import "Place.h"
#import "SelfTest.h"
#import "Style.h"
#import "WindowParts.h"
#import "Words.h"

void MVCheckName(void);

static NSEvent *pressAt(MVWindow *window, NSPoint at) {
  return [NSEvent mouseEventWithType:NSEventTypeLeftMouseDown location:at modifierFlags:0 timestamp:0 windowNumber:window.nsWindow.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
}

/// Each item as a person reads it: its name, its key, and a mark by what is shown.
static NSString *readAs(NSMenu *menu, MVWindow *window) {
  NSMutableArray<NSString *> *items = [NSMutableArray array];
  for (NSMenuItem *item in menu.itemArray) {
    [(id<NSUserInterfaceValidations>)window validateUserInterfaceItem:item];
    [items addObject:[NSString stringWithFormat:@"%@%@%@", item.title, item.keyEquivalent.length ? [@" ⌥⌘" stringByAppendingString:item.keyEquivalent] : @"", item.state == NSControlStateValueOn ? @" on" : @""]];
  }
  return [items componentsJoinedByString:@", "];
}

void MVCheckName(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"name",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1000, 700)];
  [window showPane:MVPaneLogs];
  MVPump(0.05);
  [window.nsWindow layoutIfNeeded];
  MVPaneName *name = window.inspector.name;
  MVSlotGround *slot = (MVSlotGround *)name.superview;
  NSRect at = [name convertRect:name.bounds toView:nil], words = [name convertRect:[name.words alignmentRectForFrame:name.words.frame] toView:nil];
  NSView *chevron = [name valueForKey:@"_chevron"];
  NSRect mark = [chevron convertRect:chevron.bounds toView:nil];
  // Tab stops at a button where the Mac has it stop at one: this one as at any
  NSButton *plain = [NSButton buttonWithTitle:@"" target:nil action:nil];
  [name.superview addSubview:plain];
  BOOL stands = fabs(NSMinX(at) - NSMinX(window.inspectorInWindow) - 12) < 1 && NSHeight(at) == 24 && NSMinX(mark) > NSMaxX(words) + 3 && NSMaxX(mark) < NSMaxX(at) && fabs(NSMidY(mark) - NSMidY(words)) < 2;
  MVCheck(@"inspector: the name of the tab chosen is a button as high as others, its words where the tabs begin and a chevron past them, and says its name", stands && [name.accessibilityLabel isEqual:MVWord(@"Logs")] && [name.identifier isEqual:@"inspectorName"] && name.canBecomeKeyView == plain.canBecomeKeyView, [NSString stringWithFormat:@"%@, words %@, chevron %@, %@", NSStringFromRect(at), NSStringFromRect(words), NSStringFromRect(mark), name.accessibilityLabel]);
  [plain removeFromSuperview];

  // the bar's empty room over it takes a press for itself, and moves the window
  MVOpenOutside(@"");
  NSPoint middle = NSMakePoint(NSMidX(at), NSMidY(at));
  BOOL covered = ![[window.nsWindow.contentView.superview hitTest:middle] isDescendantOf:name];
  NSEvent *passed = [slot handOn:pressAt(window, middle)];
  NSString *opened = MVLastOpened();
  MVOpenOutside(@"");
  NSPoint beside = NSMakePoint(NSMaxX(at) + 30, NSMidY(at));
  BOOL left = [slot handOn:pressAt(window, beside)] != nil && [MVLastOpened() isEqual:@""];
  MVCheck(@"inspector: a press on the name in the window's bar opens its menu, and one beside it stays the bar's", !passed && [opened isEqual:@"inspector menu"] && left, [NSString stringWithFormat:@"under the bar %d, opened %@, one beside left %d", covered, opened, left]);

  NSString *want = readAs(MVInspectorMenu(@selector(control:)), window), *read = name.menu ? readAs(name.menu, window) : @"";
  NSMenuItem *data = nil;
  for (NSMenuItem *item in name.menu.itemArray)
    if ([item.representedObject isEqual:@"pane:Data"]) data = item;
  if (data) [NSApp sendAction:data.action to:data.target from:data];
  MVPump(0.05);
  MVCheck(@"inspector: the name's menu has the panes by name with the keys of View › Inspector, marks the one shown, and shows the one chosen", [read containsString:[MVWord(@"Logs") stringByAppendingString:@" ⌥⌘3 on"]] && [read isEqual:want] && window.inspector.chosen == MVPaneData && [name.words.stringValue isEqual:MVWord(@"Data")], [NSString stringWithFormat:@"%@; then %@", read, name.words.stringValue]);
  MVCheck(@"inspector: a tab kept by the name it had in 1.7 is the one it was", [window.inspector paneNamed:@"AI Client"] == MVPaneActivity && [window.inspector paneNamed:@"Steps"] == [window.inspector paneNamed:@"Flow"], nil);
  [window leave];
}
