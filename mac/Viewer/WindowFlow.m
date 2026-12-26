// A window's part in a recording and in what is under the pointer: the parent reads and writes, the pane says what it
// is told, and this keeps the two and the picture in step.
#import "Peers.h"
#import "Style.h"
#import "WindowParts.h"
#import "Words.h"

@implementation MVWindow (Flow)

/// The pointer is asked about only while the Flow pane shows or an element is to be selected: its read costs the device.
- (void)watchElements {
  // one not made yet holds no click and looks at nothing: Flow chosen has made it
  MVFlowPane *pane = (MVFlowPane *)[self.inspector madePane:MVPaneFlow];
  MVView *view = (MVView *)self.screenView;
  BOOL flowing = self.inspecting && self.inspector.flowing;
  // a click to copy or assert is the pane's: left, a click touches again, and the pane says Touch when it comes back
  if (!flowing && pane.clickDoes) [pane chooseClick:@""];
  // one to select an element copies, whatever a person had chosen there before it
  if (flowing && _selecting && ![pane.clickDoes isEqual:@"copy"]) [pane chooseClick:@"copy"];
  // the pane's change of click may have ended the selection
  BOOL wanted = flowing || _selecting;
  view.clickDoes = flowing ? pane.clickDoes : _selecting ? @"copy"
                                                         : nil;
  if (wanted == view.inspects) return;
  view.inspects = wanted;
  if (!wanted) [view showMark:nil];
  MVEmitFrom(self.screenView, @{@"op": @"inspect", @"on": @(wanted)});
}

- (void)chooseClick:(NSString *)does {
  [self.inspector.flow chooseClick:does];
}

- (void)clickChosen {
  if (_selecting && ![((MVFlowPane *)[self.inspector madePane:MVPaneFlow]).clickDoes isEqual:@"copy"]) _selecting = NO;
  [self showSelecting];
}

- (void)selectElement {
  if ([self endSelecting]) return;
  _selecting = YES;
  [self showSelecting];
  // Esc is this window's while it is on, wherever the keyboard was
  [self.nsWindow makeFirstResponder:self.screenView];
}

- (BOOL)endSelecting {
  if (!_selecting) return NO;
  _selecting = NO;
  if (self.inspecting && self.inspector.flowing) [self.inspector.flow chooseClick:@""];
  [self showSelecting];
  return YES;
}

- (void)showSelecting {
  [self paintSelecting];
  [self watchElements];
}

- (void)paintSelecting {
  [self.bar paint:@"selectElement" symbol:MVControlSymbol(@"selectElement") color:_selecting ? MVAccent() : MVInkColor()];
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
  [self.bar setRecording:@"recordFlow" symbol:@"hand.tap.fill" says:@"Stop Recording Flow" on:on];
  if (self.line.flow == on) return;
  self.line.flow = on;
  [self showState];
}

- (void)showElement:(NSDictionary *)message {
  [(MVView *)self.screenView showMark:message[@"rect"]];
  [(MVFlowPane *)[self.inspector madePane:MVPaneFlow] showElement:message];
}

@end
