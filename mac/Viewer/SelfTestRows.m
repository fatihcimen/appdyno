// A row of a list in a device's window or its Network window, and an item of the Network pane's menu, chosen by a message: in the test build
// alone, for what looks at a pane with a row chosen in it. A table in a window kept behind takes a test's click on some versions of macOS and not on others.
#import "SelfTest.h"
#import "Viewer.h"
#import "Window.h"
#import <objc/runtime.h>

/// The list that shows, under a view, with a row of that title: a list, or the Network window's table.
static id _Nullable listWith(NSView *view, NSString *title) {
  if (view.isHiddenOrHasHiddenAncestor) return nil;
  if (([view isKindOfClass:MVList.class] || [view isKindOfClass:MVNetworkTable.class]) && [[[(id)view rows] valueForKey:@"title"] containsObject:title]) return view;
  for (NSView *child in view.subviews) {
    id found = listWith(child, title);
    if (found) return found;
  }
  return nil;
}

/// The field of that name under a view takes those words, and says it changed, as typing in it would.
static void typeIn(NSView *view, NSString *name, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [view.identifier isEqual:name]) {
    ((NSTextField *)view).stringValue = words;
    [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:view];
  }
  for (NSView *child in view.subviews) typeIn(child, name, words);
}

@implementation MVStage (Rows)

+ (void)load {
  method_exchangeImplementations(class_getInstanceMethod(self, @selector(poke:)), class_getInstanceMethod(self, @selector(pokeOrRow:)));
}

/// `row` names a row by what it says; every other poke is the stage's own.
- (void)pokeOrRow:(NSDictionary *)m {
  MVWindow *shown = [self valueForKey:@"_window"];
  // an item of the Network pane's own menu, by its name: a menu opened in a window kept behind would open on a person's screen
  if ([m[@"choose"] isKindOfClass:NSString.class]) return [shown.inspector.network choose:m[@"choose"]];
  // words in a field of the window, by the field's name, as if a person had typed them: a window kept behind has no keyboard
  // the device's window, and its Network window where that shows
  NSWindow *network = shown.inspector.networkWindow.isVisible ? shown.inspector.networkWindow : nil;
  if ([m[@"field"] isKindOfClass:NSString.class]) {
    typeIn(shown.nsWindow.contentView, m[@"field"], [m[@"value"] description] ?: @"");
    if (network) typeIn(network.contentView, m[@"field"], [m[@"value"] description] ?: @"");
    return;
  }
  NSString *title = [m[@"row"] isKindOfClass:NSString.class] ? m[@"row"] : nil;
  // exchanged at load: this is the stage's own `poke:`
  if (!title) return [self pokeOrRow:m];
  // the window's table before the summary's latest, which lists the same
  id list = (network ? listWith(network.contentView, title) : nil) ?: listWith(shown.nsWindow.contentView, title);
  if (list) MVPokeListRow(list, title);
  MVEmit(@{@"op": @"clicked", @"name": title, @"found": @(list != nil)});
}

@end
