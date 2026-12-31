// What a press in the Network window does at once, with no question before it, and what takes it back: a capture stopped,
// whose requests stay in the list to be read and saved, and whose rules and speed a line over it keeps for the next one;
// another begun in its place, the requests pinned of the last one still there to save; and a rule deleted, or what was
// kept taken off. Each is said once, in the window it was done in.
#import "NetworkPane.h"
#import "Place.h"
#import "Undo.h"
#import "Words.h"

@implementation MVNetworkPane (Stop)

- (void)stop {
  _stops = YES;
  // a stop is answered once the capture is read, which for a trace takes about a minute: its time is said as it goes
  NSString *words = MVWord([_capturing isEqual:@"trace"] ? @"Stopping the capture: reading the trace takes about a minute" : @"Stopping the capture");
  [self foot:@{@"sending": words, @"since": NSDate.date}];
  [self offerGo];
  [self send:@"networkStop"];
}

/// Said once: over the list where one stands, with what is kept for the next capture, and at the foot where none does
/// or the window is shut, as Stop is in the Inspector too.
- (BOOL)saysStop:(NSDictionary *)m {
  if (!m[@"ok"] || !_stops) return NO;
  _stops = NO;
  return [m[@"ok"] boolValue] && _allRows.count && !_har && _home.isVisible;
}

- (void)sayKept:(BOOL)over {
  BOOL held = !_capturing && !_har && !self.connects;
  _keptLine.stopped = held && over;
  _keptLine.stoppedBy = _endedBy;
  _keptLine.lost = _lost;
  _keptLine.whole = _kept;
  _keptLine.rules = held ? _rulesSaid.count : 0;
  _keptLine.choices = held && (_strictSaid || _unmatchedSaid);
  _keptLine.speed = held && _throttle.indexOfSelectedItem > 0 ? _throttle.titleOfSelectedItem : nil;
  [_keptLine tell];
}

- (BOOL)offersBack:(NSDictionary *)m {
  if (![m[@"undo"] isKindOfClass:NSNumber.class]) return NO;
  // the pane's own window where it shows, else the Inspector's
  NSWindow *window = _home.isVisible ? _home : _side.hostWindow;
  // at the foot of the rules or of the list, whichever it was done in
  NSResponder *at = !_home.isVisible ? window : _onRules ? _rules
                                                         : _list;
  __weak MVNetworkPane *weak = self;
  void (^back)(NSString *_Nullable) = ^(NSString *_Nullable file) {
    MVNetworkPane *pane = weak;
    NSMutableDictionary *undo = [@{@"op": @"control", @"name": @"undo", @"id": m[@"undo"]} mutableCopy];
    if (file) undo[@"file"] = file;
    if (pane) MVPaneSend(pane, undo);
  };
  if ([m[@"undoes"] isEqual:@"networkStart"]) {
    NSString *words = _pinsLeft == 1 ? MVWord(@"Capture started. The request you pinned is no longer in the list.") : MVFormat(@"Capture started. The %@ requests you pinned are no longer in the list.", @[MVCount(_pinsLeft)]);
    MVToastUndo(at, words, @"Save…", nil, ^{
      MVNetworkPane *pane = weak;
      // a window kept behind opens no panel, and what it saves goes to the Desktop
      if (MVPlaceIsBehind() || !window) back(nil);
      else [pane pickHarTo:window then:back];
    });
    return YES;
  }
  return MVToastAnswered(at, m, ^(NSDictionary *message) {
           MVNetworkPane *pane = weak;
           if (pane) MVPaneSend(pane, message);
         }) != nil;
}

@end
