// A window's part in a recording and in what is under the pointer: the parent reads and writes, the pane says what it
// is told, and this keeps the two and the picture in step.
#import "Viewer.h"
#import "Window.h"
#import "Words.h"

@implementation MVWindow (Flow)

/// The pointer is asked about only while the Flow pane shows: an element's read costs the device.
- (void)watchElements {
  // one not made yet holds no click and looks at nothing: Flow chosen has made it
  MVFlowPane *pane = (MVFlowPane *)[self.inspector madePane:MVPaneFlow];
  MVView *view = (MVView *)self.screenView;
  BOOL wanted = self.inspecting && self.inspector.flowing;
  // a click to copy or assert is the pane's: left, a click touches again, and the pane says Touch when it comes back
  if (!wanted && pane.clickDoes) [pane chooseClick:@""];
  view.clickDoes = wanted ? pane.clickDoes : nil;
  view.inspects = wanted;
  if (wanted == pane.looking) return;
  pane.looking = wanted;
  if (!wanted) [view showMark:nil];
  MVEmitFrom(self.screenView, @{@"op": @"inspect", @"on": @(wanted)});
}

- (void)chooseClick:(NSString *)does {
  [self.inspector.flow chooseClick:does];
}

- (void)showFlow:(NSDictionary *)message {
  MVFlowPane *pane = self.inspector.flow;
  BOOL on = [message[@"on"] boolValue];
  // a recording is for watching: its steps come up beside the device, unless it began beside the AI Client's calls,
  // whose pane says it as well
  if (on && !pane.recording && self.inspector.chosen != MVPaneActivity) [self showPane:MVPaneFlow];
  pane.recording = on;
  [self paintFlow:on];
  [pane show:message];
  [self.inspector showRecording:message];
}

- (void)paintFlow:(BOOL)on {
  NSButton *button = [self.bar buttonNamed:@"recordFlow"];
  button.image = [NSImage imageWithSystemSymbolName:on ? @"hand.tap.fill" : @"hand.tap" accessibilityDescription:on ? MVWord(@"Stop Recording Flow") : MVControlTitle(@"recordFlow")];
  button.contentTintColor = on ? MVRed() : MVInkColor();
}

- (void)showElement:(NSDictionary *)message {
  [(MVView *)self.screenView showMark:message[@"rect"]];
  [self.inspector.flow showElement:message];
}

@end
