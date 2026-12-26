// A row of a list in a device's window or its Network window, and an item of the Network pane's menu, chosen by a message: in the test build
// alone, for what looks at a pane with a row chosen in it, by the list's own calls and no click.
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

/// The field of that name a window shows, in its toolbar as well as in what it holds, its sheet's before its own.
static NSTextField *_Nullable fieldUnder(NSView *view, NSString *name) {
  if (view.hidden) return nil;
  if ([view isKindOfClass:NSTextField.class] && [view.identifier isEqual:name]) return (NSTextField *)view;
  for (NSView *child in view.subviews) {
    NSTextField *found = fieldUnder(child, name);
    if (found) return found;
  }
  return nil;
}

static NSTextField *_Nullable fieldIn(NSWindow *_Nullable window, NSString *name) {
  NSWindow *in = window.attachedSheet ?: window;
  return in ? fieldUnder(in.contentView.superview ?: in.contentView, name) : nil;
}

/// Words typed over what a field says, by its editor as a person's keys do: its delegate hears of them, and a search field
/// acts on them, which a word set in it and said to have changed does not.
static BOOL typeOver(NSTextField *_Nullable field, NSString *words) {
  if (!field.editable || ![field.window makeFirstResponder:field]) return NO;
  NSTextView *editor = (NSTextView *)field.currentEditor;
  [editor selectAll:nil];
  if (words.length) [editor insertText:words replacementRange:NSMakeRange(NSNotFound, 0)];
  else [editor deleteBackward:nil];
  return [field.stringValue isEqual:words];
}

@implementation MVStage (Rows)

+ (void)load {
  method_exchangeImplementations(class_getInstanceMethod(self, @selector(poke:)), class_getInstanceMethod(self, @selector(pokeOrRow:)));
}

/// `row` names a row by what it says, `field` a field and `press` a button of a question; every other poke is the stage's
/// own.
- (void)pokeOrRow:(NSDictionary *)m {
  MVWindow *shown = [self valueForKey:@"_window"];
  // an item of the Network pane's own menu, by its name: a menu opened in a window kept behind would open on a person's screen
  if ([m[@"choose"] isKindOfClass:NSString.class]) return [shown.inspector.network choose:m[@"choose"]];
  // words in a field of the window, by the field's name, as if a person had typed them: a window kept behind has no keyboard
  // the device's window, and its Network window where that shows
  NSWindow *network = shown.inspector.networkWindow.isVisible ? shown.inspector.networkWindow : nil;
  if ([m[@"field"] isKindOfClass:NSString.class]) {
    NSTextField *field = fieldIn(network, m[@"field"]) ?: fieldIn(shown.nsWindow, m[@"field"]);
    // a test is told whether its words stand there: typed nowhere, they looked like a search that found nothing
    BOOL typed = typeOver(field, [m[@"value"] description] ?: @"");
    return MVEmit(@{@"op": @"clicked", @"name": m[@"field"], @"found": @(typed)});
  }
  if ([m[@"press"] isKindOfClass:NSString.class]) {
    // a button of the system's own question: in a window kept behind it is never key, and takes no first click
    NSButton *button = (NSButton *)MVFindControl((network.attachedSheet ?: shown.nsWindow.attachedSheet).contentView, m[@"press"]);
    BOOL asked = button.enabled;
    [button performClick:nil];
    return MVEmit(@{@"op": @"clicked", @"name": m[@"press"], @"found": @(asked)});
  }
  NSString *title = [m[@"row"] isKindOfClass:NSString.class] ? m[@"row"] : nil;
  // exchanged at load: this is the stage's own `poke:`
  if (!title) return [self pokeOrRow:m];
  // the window's table before the summary's latest, which lists the same
  id list = (network ? listWith(network.contentView, title) : nil) ?: listWith(shown.nsWindow.contentView, title);
  if (list) MVChooseRowForSetUp(list, title);
  MVEmit(@{@"op": @"clicked", @"name": title, @"found": @(list != nil)});
}

@end
