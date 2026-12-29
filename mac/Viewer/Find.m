// Edit › Find, ⌘F: the keyboard in the search of the Inspector's pane shown, as a Mac app's Find goes to what is in front.
// Network's search is its window's filter; a pane with no search has none, and the hub's sidebar takes ⌘F then.
#import "Inspector.h"
#import "Network.h"
#import "Window.h"

/// The first search field of a pane that a person could type in now.
static NSSearchField *_Nullable searchIn(NSView *_Nullable view) {
  if ([view isKindOfClass:NSSearchField.class] && ((NSSearchField *)view).enabled && !view.isHiddenOrHasHiddenAncestor) return (NSSearchField *)view;
  for (NSView *part in view.subviews) {
    NSSearchField *found = searchIn(part);
    if (found) return found;
  }
  return nil;
}

@implementation MVInspector (Find)

- (BOOL)canFind {
  return self.chosen == MVPaneNetwork || searchIn([self madePane:self.chosen]) != nil;
}

- (void)find {
  if (self.chosen == MVPaneNetwork) {
    MVNetworkPane *network = self.network;
    return [network openWindowThen:^{
      [network focusFilter];
    }];
  }
  NSSearchField *field = searchIn([self madePane:self.chosen]);
  [field.window makeFirstResponder:field];
}

@end
