// What a press in the Network window does at once, with no question before it, and what takes it back: a capture stopped,
// whose requests stay in the list to be read and saved, and which starts again with the rules and the speed that ended
// with it; another begun in its place, the requests pinned of the last one still there to save; and a rule deleted. Each
// is said once, in a line under the toolbar of the window it was done in.
#import "NetworkPane.h"
#import "Place.h"
#import "Undo.h"
#import "Words.h"

@implementation MVNetworkPane (Stop)

/// What a stop ends beside the capture, as a person reads it: its rules and its speed; nil where it holds neither.
- (nullable NSString *)ends {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  NSUInteger rules = _rulesSaid.count;
  if (rules) [parts addObject:MVFormat(rules == 1 ? @"%@ rule" : @"%@ rules", @[MVCount(rules)])];
  if (_throttle.indexOfSelectedItem > 0) [parts addObject:_throttle.titleOfSelectedItem];
  return parts.count == 2 ? MVFormat(@"%@ and %@", parts) : parts.firstObject;
}

- (void)stop {
  _ended = self.ends;
  // a stop is answered once the capture is read, which for a trace takes about a minute: its time is said as it goes
  NSString *words = MVWord([_capturing isEqual:@"trace"] ? @"Stopping the capture: reading the trace takes about a minute" : @"Stopping the capture");
  [self foot:@{@"sending": words, @"since": NSDate.date}];
  [self offerGo];
  [self send:@"networkStop"];
}

- (BOOL)offersBack:(NSDictionary *)m {
  if (![m[@"undo"] isKindOfClass:NSNumber.class]) return NO;
  // the pane's own window where it shows, else the Inspector's
  NSWindow *window = _home.isVisible ? _home : _side.hostWindow;
  __weak MVNetworkPane *weak = self;
  void (^back)(NSString *_Nullable) = ^(NSString *_Nullable file) {
    MVNetworkPane *pane = weak;
    NSMutableDictionary *undo = [@{@"op": @"control", @"name": @"undo", @"id": m[@"undo"]} mutableCopy];
    if (file) undo[@"file"] = file;
    if (pane) MVPaneSend(pane, undo);
  };
  if ([m[@"undoes"] isEqual:@"networkStart"]) {
    NSString *words = _pinsLeft == 1 ? MVWord(@"Capture started. The request you pinned is no longer in the list.") : MVFormat(@"Capture started. The %@ requests you pinned are no longer in the list.", @[MVCount(_pinsLeft)]);
    MVToastUndo(window, words, @"Save…", nil, ^{
      MVNetworkPane *pane = weak;
      // a window kept behind opens no panel, and what it saves goes to the Desktop
      if (MVPlaceIsBehind() || !window) back(nil);
      else [pane pickHarTo:window then:back];
    });
    return YES;
  }
  if ([m[@"undoes"] isEqual:@"networkStop"]) {
    MVToastUndo(window, _ended ? MVFormat(@"Capture stopped. %@ ended with it.", @[_ended]) : MVWord(@"Capture stopped"), @"Start Again", @"Stop Capture", ^{
      back(nil);
    });
    return YES;
  }
  return MVToastAnswered(window, m, ^(NSDictionary *message) {
           MVNetworkPane *pane = weak;
           if (pane) MVPaneSend(pane, message);
         }) != nil;
}

@end
