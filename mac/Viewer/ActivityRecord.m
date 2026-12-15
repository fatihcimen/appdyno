// The AI Client pane's Record Flow, as the toolbar's, worded for what comes: what the client does on this device from now
// on, and a person's clicks with it, written as a flow. What it ran before is no flow: no screen or selector of it was
// kept. While it records, what it records, its steps and its time stand beside Stop.
#import "Activity.h"
#import "FlowPane.h"
#import "Place.h"
#import "Words.h"

@implementation MVActivityPane (Record)

/// Its button, and the words beside it that say what it does, or what it records.
- (NSView *)makeRecord {
  _record = MVPlaceButton(@"Record Flow", @"recordFlow", self, @selector(recordFlow:));
  _recording = MVPaneNote(@"");
  // its time ticks in place
  _recording.font = [NSFont monospacedDigitSystemFontOfSize:_recording.font.pointSize weight:NSFontWeightRegular];
  _recording.maximumNumberOfLines = 0;
  // its lines at the width Record Flow leaves it: measured at none, it stood one line high and was cut
  MVWrapsAtItsWidth(_recording, MVInspectorMostWidth);
  [self showRecording:@{}];
  return MVPlaceRow(_recording, @[_record]);
}

/// As the toolbar's Record Flow asks it: the parent starts the recording, or stops and saves it.
- (void)recordFlow:(id)sender {
  MVEmitFrom(self, @{@"op": @"control", @"name": @"recordFlow"});
}

- (void)showRecording:(NSDictionary *)message {
  _on = [message[@"on"] boolValue];
  BOOL starting = [message[@"starting"] boolValue];
  _recorded = [message[@"steps"] isKindOfClass:NSArray.class] ? message[@"steps"] : @[];
  _since = _on && [message[@"since"] isKindOfClass:NSNumber.class] ? [NSDate dateWithTimeIntervalSince1970:[message[@"since"] doubleValue] / 1000] : nil;
  _record.title = MVWord(_on ? @"Stop" : starting ? @"Starting"
                                                  : @"Record Flow");
  _record.enabled = !starting;
  _record.hasDestructiveAction = _on;
  _record.toolTip = MVWord(_on ? @"Stops the recording and saves the flow" : @"Records what the client does next on this device");
  [self sayRecording];
  [self keepTime];
}

/// Its time is counted only while the pane is in a window: one let go of, or another pane shown, counts none.
- (void)keepTime {
  __weak MVActivityPane *weak = self;
  _tick = MVEverySecond(_tick, _on && _since && self.window, ^{
    [weak sayRecording];
  });
}

- (void)sayRecording {
  _recording.stringValue = _on ? MVRecordingSaid(_recorded, _since) : MVWord(@"Records what the client does next on this device");
}

@end
