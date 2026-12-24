// What the Network pane offers as it stands: what starts, stops or closes what it lists, the sections, the filter and the
// list's note, each shown or hidden by what the pane was last told.
#import "Choices.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

/// A control stands in the card that starts a capture, or in the row of one that runs or has ended.
static void stand(NSView *view, NSStackView *stack, NSUInteger at, BOOL wide) {
  if (view.superview == stack) return;
  [view removeFromSuperview];
  // as wide as the card, or as wide as its own words in a row
  [view setContentHuggingPriority:wide ? 1 : NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  [stack insertArrangedSubview:view atIndex:MIN(at, stack.arrangedSubviews.count)];
}

@implementation MVNetworkPane (Lays)

/// What the pane says and offers, from what it was last told.
- (void)layOut {
  NSString *via = _capturing;
  if (!via && _ways.count) via = _ways[MAX(0, _way.indexOfSelectedItem)];
  BOOL probe = self.probing, any = _allRows.count > 0;
  // a capture that ended leaves its list, and the words that narrow it
  BOOL left = !_capturing && any, starts = !_capturing && !any;
  if (!probe) _onRules = NO;
  _sections.chosen = _onRules;
  [_sections setCount:any || probe ? MVCount(_total) : nil at:0];
  [_sections setCount:_rulesSaid.count ? MVCount(_rulesSaid.count) : nil at:1];
  // Start stands in the card while nothing has been captured, with the way where the device has more than one; then in
  // the capture's row, as Stop, and as Start again beside the list a capture left; a HAR's has Close HAR in its place
  stand(_go, starts ? _cardRows : _captureRow, starts ? NSUIntegerMax : 0, starts);
  _go.title = MVWord(_capturing ? @"Stop" : @"Start");
  // the one filled button is the one to press next: a capture that runs has none
  _go.quiet = _capturing != nil;
  _go.hidden = _har || (!_capturing && !_ways.count);
  _shut.hidden = !_har;
  // a pop-up or a box stands in the pane once it first shows: hidden, its first layout, SwiftUI's, held the pane's first show
  _way.hidden = _capturing || _har || _ways.count < 2;
  if (!_way.hidden) stand(_way, starts ? _cardRows : _captureRow, starts ? 2 : NSUIntegerMax, starts);
  _bodies.hidden = _capturing || !([via isEqual:@"probe"] || [via isEqual:@"dart"] || ([via isEqual:@"proxy"] && !_proxy));
  if (!_bodies.hidden) stand(_bodies, _cardRows, [_cardRows.arrangedSubviews indexOfObject:_go], YES);
  _captureRow.hidden = starts;
  _again.hidden = !_capturing || probe || _har;
  _dot.hidden = !_capturing || _har;
  _throttle.hidden = !probe;
  if (probe) stand(_throttle, _captureRow, [_captureRow.arrangedSubviews indexOfObject:_tortoise] + 1, NO);
  if (!probe) _tortoise.hidden = YES;
  else _tortoise.hidden = _throttle.indexOfSelectedItem == 0;
  [self sayState];
  _sections.hidden = !probe;
  _grouping.hidden = _onRules || !any;
  // it stands in the toolbar whatever there is, taking words where there is a list to narrow
  _filter.looksInside = self.ofFile || (_capturing && _keeps);
  _filter.enabled = !_onRules && (any || _filter.words.length || _filter.failedOnly);
  (_onRules ? self.rules : _rules).hidden = !_onRules;
  _rulesPlace.hidden = !_onRules;
  _split.hidden = _onRules || !_list.rows.count;
  // the list shown again takes a text size chosen while it stood hidden, before it is drawn
  MVTakeTextSizesNow(_split);
  _card.hidden = _onRules || any;
  _cardPlace.hidden = _card.hidden;
  _phone.compact = _capturing != nil;
  if (!_card.hidden) [self sayCard:via];
  // the list is the latest of more; and what a capture that ended can no longer do, with why
  NSMutableArray<NSString *> *notes = [NSMutableArray array];
  if (_cutSays) [notes addObject:_cutSays];
  if (_har && _noteSaid.length) [notes addObject:MVWord(_noteSaid)];
  // a HAR's list is the file's, whatever the capture under it came to
  BOOL over = left && _wasProbe && !_har;
  if (over) [notes addObject:MVWord(_kept ? @"Capture stopped. You can read, copy and save its requests here until a new one starts." : @"The capture has ended. You can still search its requests. Copying, mocking and saving require an active capture.")];
  _note.stringValue = [notes componentsJoinedByString:@"\n"];
  _note.hidden = _onRules || !notes.count;
  _listHead.hidden = _note.hidden && _grouping.hidden;
  _slack.hidden = !_split.hidden || _onRules;
  [self sayNone:any && !_list.rows.count];
  [_split adjustSubviews];
  // how the list is ordered is offered wherever there is a list; what acts on the capture, while one with rules runs;
  // and a HAR is opened from it wherever the pane is
  _more.hidden = NO;
  _more.enabled = YES;
  if (!probe) _more.toolTip = over && !_kept ? MVWord(@"You can still search. Copying, mocking and saving require an active capture.") : MVWord(@"More");
  [self sayCompare];
  [self showBar];
  [self nameHome];
  [_side showPane];
}

@end
