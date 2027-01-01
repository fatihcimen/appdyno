// What the Network pane offers as it stands: the card that starts a capture, the requests or the rules, the filter and
// the list's note, each shown or hidden by what the pane was last told.
#import "Choices.h"
#import "NetworkSources.h"
#import "NetworkSpread.h"
#import "NetworkWhere.h"
#import "Place.h"
#import "Words.h"

@implementation MVNetworkPane (Lays)

/// What the pane says and offers, from what it was last told.
- (void)layOut {
  NSString *via = _capturing ?: self.wayNow;
  BOOL probe = self.probing, any = _allRows.count > 0;
  // a capture that ended leaves its list, and the words that narrow it
  BOOL left = !_capturing && any, starts = !_capturing && !any;
  if (_capturing && any) _listed = YES;
  [self placeRules];
  // an iPhone's page takes the room while there is something to do on the phone
  BOOL connects = self.connects;
  _phone.hidden = !connects;
  // the card has Start in it while nothing has been captured, with the way where the device has more than one, and what
  // to keep; once a list stands, Start is the toolbar's, and the way is in More
  _begin.hidden = !starts || _har || !(_ways.count || _refused);
  _way.hidden = !starts || _har || _ways.count < 2;
  _bodies.hidden = _capturing || !([via isEqual:@"probe"] || [via isEqual:@"dart"] || [via isEqual:MVNetworkWifi] || ([via isEqual:@"proxy"] && !_proxy));
  [self sayBar];
  // a HAR's list is the file's, whatever the capture under it came to
  BOOL over = left && !_har;
  // what narrows a list stands over it, and over one that it left empty
  _scope.hidden = !any || connects;
  [_conditions stand:!_scope.hidden];
  [_spread stand:!_scope.hidden];
  // it stands in the toolbar whatever there is, taking words where there is a list to narrow
  _filter.looksInside = _keeps;
  _filter.enabled = (any && !connects) || _filter.narrows;
  // nothing is sent once the capture is over: what was written of a new request is there in the next one
  if (!self.probing) [_detailView leaveNew];
  _split.hidden = connects || (!_onRules && !_detailView.writes && !_list.rows.count && !_rowsDue);
  // the list shown again takes a text size chosen while it stood hidden, before it is drawn
  MVTakeTextSizesNow(_split);
  _card.hidden = _onRules || any || connects;
  _cardPlace.hidden = _card.hidden;
  if (_card.hidden) [self doubtLater:NO];
  if (!_card.hidden) [self sayCard:via];
  [self sayKept:over];
  // what a file lacks, with why
  NSMutableArray<NSString *> *notes = [NSMutableArray array];
  if (_har && _noteSaid.length) [notes addObject:MVWord(_noteSaid)];
  _note.stringValue = [notes componentsJoinedByString:@"\n"];
  _note.hidden = !notes.count || connects;
  _listHead.hidden = _note.hidden;
  _slack.hidden = connects || !_split.hidden || !_card.hidden;
  [self sayNone:!connects && any && !_list.rows.count && !_rowsDue];
  [_split adjustSubviews];
  // how the list is ordered is offered wherever there is a list; what acts on the capture, while one with rules runs;
  // and a HAR is opened from it wherever the pane is
  _more.hidden = NO;
  _more.enabled = YES;
  if (!probe) _more.toolTip = over && !_kept ? MVWord(@"You can still search. Copying, answering and saving need an active capture.") : MVWord(@"More");
  [self sayCompare];
  [self tellRules];
  [self nameHome];
  // last, as it stands and goes with the scope bar, whatever hides that
  [self tellFoot];
  [self fitSources];
  [_side showPane];
}

@end
