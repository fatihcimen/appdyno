// The question the Network pane asks before a stop ends what a person may not mean to lose: the rules and the speed the
// capture holds, an agent's as much as theirs, or a capture another started. Asked once, in a sheet: "Stop the
// capture?", with what ends and who started it, and Save…, Stop Without Saving and Cancel, Save… naming the HAR's file in
// a save panel; and as the window closes, where closing ends a capture it started that holds what it did not make.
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
  if (!closing && !ends && !_capturedBy) return [self stop:NO file:nil closing:NO];
  // on the window that closes, or the one Stop was pressed in: the pane's own where it shows, else the Inspector's
  NSWindow *window = closing || !_home.isVisible ? _side.hostWindow : _home;
  if (!window || [window.attachedSheet.identifier isEqual:kSheet]) return;
  // a HAR holds the requests a capture lists: one that only counts has none to keep
  BOOL saves = MVNetworkLists(_capturing);
  NSMutableArray<NSString *> *says = [NSMutableArray array];
  if (ends) [says addObject:MVFormat(@"Stopping also ends %@.", @[ends])];
  if (_capturedBy) [says addObject:MVFormat(@"%@ started this capture.", @[_capturedBy])];
  if (saves) [says addObject:MVWord(@"Save its requests as a HAR file to keep them.")];
  NSAlert *alert = [NSAlert new];
  alert.messageText = MVWord(@"Stop the capture?");
  alert.informativeText = [says componentsJoinedByString:@" "];
  // Save… where there is a list to keep, as a document's Save is, Return's; else Cancel is, and Stop warns
  if (saves) [alert addButtonWithTitle:MVWord(@"Save…")].identifier = @"networkSaveStop";
  else [alert addButtonWithTitle:MVWord(@"Cancel")].identifier = @"networkStopCancel";
  NSButton *stop = [alert addButtonWithTitle:MVWord(saves ? @"Stop Without Saving" : @"Stop")];
  stop.identifier = @"networkStopNow";
  stop.hasDestructiveAction = YES;
  if (saves) {
    NSButton *cancel = [alert addButtonWithTitle:MVWord(@"Cancel")];
    cancel.identifier = @"networkStopCancel";
    cancel.keyEquivalent = @"\033";
  }
  alert.window.identifier = kSheet;
  __weak MVNetworkPane *weak = self;
  [alert beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSAlertSecondButtonReturn) [weak stop:NO file:nil closing:closing];
                  else if (saves && answer == NSAlertFirstButtonReturn) [weak saveThenStopOn:window closing:closing];
                }];
}

/// Save… chosen: the file named in a save panel on the same window, then the stop that writes it there. A window kept
/// behind opens no panel, and its HAR goes to the Desktop.
- (void)saveThenStopOn:(NSWindow *)window closing:(BOOL)closing {
  if (MVPlaceIsBehind()) return [self stop:YES file:nil closing:closing];
  __weak MVNetworkPane *weak = self;
  // the question's sheet ends first: one sheet stands on a window at a time
  dispatch_async(dispatch_get_main_queue(), ^{
    [weak pickHarTo:window
               then:^(NSString *file) {
                 [weak stop:YES file:file closing:closing];
               }];
  });
}

/// The capture ended by the parent, saved as a HAR first where a person chose so: to the file they named, else the Desktop.
- (void)stop:(BOOL)save file:(nullable NSString *)file closing:(BOOL)closing {
  _go.enabled = NO;
  _closing = closing;
  // a stop is answered once the capture is read, which for a trace takes about a minute: its time is said as it goes
  NSString *words = MVWord([_capturing isEqual:@"trace"] ? @"Stopping the capture: reading the trace takes about a minute" : @"Stopping the capture");
  [self foot:@{@"sending": words, @"since": NSDate.date}];
  NSMutableDictionary *stop = [@{@"op": @"control", @"name": @"networkStop"} mutableCopy];
  if (save) stop[@"save"] = @YES;
  if (save && file) stop[@"file"] = file;
  MVPaneSend(self, stop);
}

@end
