// The rules beside the list of the Network window, in the place of the card of the request chosen: opened and closed,
// told what the list holds, and the bar at the start of each request the rule open would take. Closed, the card that
// stood there stands again.
#import "Choices.h"
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Present.h"
#import "Window.h"
#import "Words.h"

@implementation MVNetworkPane (Rules)

- (BOOL)takesRules {
  return [_capturing isEqual:@"probe"] || (_capturing && _own);
}

/// Made as they first show or are asked of, with what the parent said of them: laid out with the pane while they stood
/// hidden, their form held its first show for 60 ms.
- (MVNetworkRules *)rules {
  if (_rules) return _rules;
  _rules = [MVNetworkRules new];
  _rules.hidden = YES;
  __weak MVNetworkPane *weak = self;
  _rules.onSend = ^(NSDictionary *message) {
    MVPaneSend(weak, message);
  };
  _rules.onClose = ^{
    [weak closeRules];
  };
  _rules.onShow = ^{
    [weak showNextTaken];
  };
  _rules.onTakes = ^(NSSet<NSString *> *keys) {
    [weak mark:keys];
  };
  [_rules show:_rulesSaid];
  [_rules showStrict:_strictSaid unmatched:_unmatchedSaid];
  [_rules showScenarios:_scenariosSaid ?: @[] chosen:_scenarioSaid];
  [self tellRules];
  return _rules;
}

- (nullable NSView *)beside {
  return _onRules ? _rules : _detailView;
}

- (void)turnRules {
  __weak MVNetworkPane *weak = self;
  if (_onRules) [_rules leave:^{
    [weak closeRules];
  }];
  else if (self.probing) [self openRules];
  if (!MVPlaceIsBehind()) MVPresent(_home, MVShowAsked);
}

- (void)openRules {
  _onRules = YES;
  [self layOut];
  [self.rules focus];
}

/// The card that stood there stands again, as wide as the rules were.
- (void)closeRules {
  if (!_onRules) return;
  CGFloat line = [self lineAt];
  _onRules = NO;
  [self layOut];
  [self showDetail:_list.selected.key];
  if (_detailView && !_detailView.hidden) [self setLine:line];
  if ([self.window.firstResponder isKindOfClass:NSWindow.class]) [self.window makeFirstResponder:_list.tableView];
}

/// One of the two stands in the split beside the list, in the room the other had.
- (void)placeRules {
  // a capture that ended takes no rule, but what a person is writing stays to be read, saved again or copied
  if (_onRules && !self.probing && !_rules.editing) _onRules = NO;
  NSView *now = _split.subviews.count > 1 ? _split.subviews[1] : nil, *want = _onRules ? self.rules : _detailView;
  _rules.hidden = !_onRules;
  if (_onRules) _detailView.hidden = YES;
  if (now == want) return;
  BOOL opens = !now || now.hidden || NSWidth(now.frame) < 1;
  CGFloat line = [self lineAt];
  if (!want) return [now removeFromSuperview];
  if (now) [_split replaceSubview:now with:want];
  else [_split addSubview:want];
  if (!_onRules) return;
  // the split shows it now, whatever it held before
  _split.hidden = NO;
  if (opens) [self giveRoom];
  else [self setLine:line];
}

- (void)tellRules {
  if (!_rules) return;
  NSMutableArray<NSString *> *keys = [NSMutableArray arrayWithCapacity:_list.rows.count];
  NSCountedSet<NSString *> *hosts = [NSCountedSet set];
  for (MVRow *row in _list.rows) [keys addObject:row.key];
  for (MVRow *row in _allRows) [hosts addObject:[_list hostOf:row]];
  _rules.off = self.takesRules ? nil : @"Start a capture in the app to turn this rule on. Until then it cannot be saved.";
  [_rules list:keys hosts:[hosts.allObjects sortedArrayUsingSelector:@selector(localizedStandardCompare:)]];
}

- (void)fillRule:(NSDictionary *)told {
  __weak MVNetworkPane *weak = self;
  // one a person is writing is not written over unasked
  [self.rules leave:^{
    MVNetworkPane *pane = weak;
    if (!pane) return;
    pane->_onRules = YES;
    [pane.rules fill:told];
    [pane layOut];
    [pane.rules focus];
  }];
}

- (void)answerRequest:(NSString *)key withValue:(NSString *)value at:(NSString *)path {
  if ([self whyOff:@"networkMockFrom" on:key]) return;
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkMockFrom", @"id": @(key.integerValue), @"path": path, @"value": value});
}

/// The requests the rule open would take, each with a bar at its start; none, no bars.
- (void)mark:(nullable NSSet<NSString *> *)keys {
  if (keys == _list.taken || [keys isEqual:_list.taken]) return;
  _list.taken = keys;
  if (!keys) _takenShown = nil;
  NSArray<MVRow *> *shown = _list.shown;
  [_list.tableView enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, NSInteger at) {
    if ([view isKindOfClass:MVNetworkRowView.class] && at >= 0 && (NSUInteger)at < shown.count) ((MVNetworkRowView *)view).taken = [keys containsObject:shown[(NSUInteger)at].key];
  }];
}

/// The next of them under the one last shown, and from the top again past the last.
- (void)showNextTaken {
  NSArray<MVRow *> *rows = _list.rows;
  NSUInteger from = _takenShown ? [[rows valueForKey:@"key"] indexOfObject:_takenShown] : NSNotFound;
  for (NSUInteger step = 1; step <= rows.count; step++) {
    NSUInteger at = from == NSNotFound ? step - 1 : (from + step) % rows.count;
    if (![_list.taken containsObject:rows[at].key]) continue;
    _takenShown = rows[at].key;
    return [_list showRow:at];
  }
}

@end
