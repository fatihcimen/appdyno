// The question the Network pane asks before a stop ends what a person may not mean to lose: the rules and the speed the
// capture holds, an agent's as much as theirs, or a capture another started. Asked once, in a sheet, with Save and Stop,
// Stop and Cancel; and as the window closes, where closing ends a capture it started that holds what it did not make.
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

static NSString *const kSheet = @"networkStop";

@implementation MVNetworkPane (Stop)

/// What a stop ends beside the capture, as a person reads it: its rules and its speed; nil where it holds neither.
- (nullable NSString *)ends {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  NSUInteger rules = _rulesSaid.count;
  if (rules) [parts addObject:MVFormat(rules == 1 ? @"%@ rule" : @"%@ rules", @[MVCount(rules)])];
  if (_throttle.indexOfSelectedItem > 0) [parts addObject:_throttle.titleOfSelectedItem];
  return parts.count == 2 ? MVFormat(@"%@ and %@", parts) : parts.firstObject;
}

- (void)askStop {
  [self ask:NO];
}

/// The window may close at once unless closing ends a capture it started, holding a rule or a speed another set: then
/// the question is asked, and the window closes once the stop it chose is answered.
- (BOOL)closes {
  BOOL others = _othersRules || (_throttleBy && _throttle.indexOfSelectedItem > 0);
  if (_closing || !_capturing || _capturedBy || !others) return YES;
  [self ask:YES];
  return NO;
}

// shortcut: the panes whose summary stands in the window, which in the hub are the device's that has the Inspector; a
// second device beside it, or one not chosen now, ends its capture unasked. Ask each stage's pane if a person meets that.
BOOL MVCapturesClose(NSWindow *window) {
  NSMutableArray<NSView *> *under = [NSMutableArray arrayWithObject:window.contentView.superview ?: NSView.new];
  while (under.count) {
    NSView *view = under.lastObject;
    [under removeLastObject];
    if ([view isKindOfClass:MVNetworkSide.class] && ![((MVNetworkSide *)view).pane closes]) return NO;
    [under addObjectsFromArray:view.subviews];
  }
  return YES;
}

/// Asked where a stop ends rules, a speed or another's capture, and on a window that closes; otherwise stopped at once.
- (void)ask:(BOOL)closing {
  NSString *ends = self.ends;
  if (!closing && !ends && !_capturedBy) return [self stop:NO closing:NO];
  // on the window that closes, or the one Stop was pressed in: the pane's own where it shows, else the Inspector's
  NSWindow *window = closing || !_home.isVisible ? _side.hostWindow : _home;
  if (!window || [window.attachedSheet.identifier isEqual:kSheet]) return;
  // a HAR holds the requests a capture lists: one that only counts has none to keep
  BOOL saves = MVNetworkLists(_capturing);
  NSString *stops = ends ? MVFormat(@"Stops %@.", @[ends]) : MVFormat(@"Stops the capture %@ started.", @[_capturedBy ?: @""]);
  NSAlert *alert = [NSAlert new];
  alert.messageText = saves ? [NSString stringWithFormat:@"%@ %@", stops, MVWord(@"Save HAR first?")] : stops;
  if (ends && _capturedBy) alert.informativeText = MVFormat(@"%@ started this capture.", @[_capturedBy]);
  if (saves) [alert addButtonWithTitle:MVWord(@"Save and Stop")].identifier = @"networkSaveStop";
  [alert addButtonWithTitle:MVWord(@"Stop")].identifier = @"networkStopNow";
  NSButton *cancel = [alert addButtonWithTitle:MVWord(@"Cancel")];
  cancel.identifier = @"networkStopCancel";
  cancel.keyEquivalent = @"\033";
  alert.window.identifier = kSheet;
  __weak MVNetworkPane *weak = self;
  [alert beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  NSModalResponse stop = saves ? NSAlertSecondButtonReturn : NSAlertFirstButtonReturn;
                  if (saves && answer == NSAlertFirstButtonReturn) [weak stop:YES closing:closing];
                  else if (answer == stop) [weak stop:NO closing:closing];
                }];
}

/// The capture ended by the parent, saved as a HAR first where a person chose so.
- (void)stop:(BOOL)save closing:(BOOL)closing {
  _go.enabled = NO;
  _closing = closing;
  // a stop is answered once the capture is read, which for a trace takes about a minute: its time is said as it goes
  NSString *words = MVWord([_capturing isEqual:@"trace"] ? @"Stopping the capture: reading the trace takes about a minute" : @"Stopping the capture");
  [self foot:@{@"sending": words, @"since": NSDate.date}];
  MVPaneSend(self, save ? @{@"op": @"control", @"name": @"networkStop", @"save": @YES} : @{@"op": @"control", @"name": @"networkStop"});
}

@end
