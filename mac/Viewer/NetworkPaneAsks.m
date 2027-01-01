// What a person asks of the Network window's requests field by field, as the pane has it: where a condition is asked
// from, why none can be now, and what is made of a header or a value of a body they see.
#import "NetworkOwn.h"
#import "NetworkSources.h"
#import "NetworkSpread.h"
#import "NetworkWhere.h"
#import "Words.h"

@implementation MVNetworkPane (Asks)

- (NSView *)placeToAsk {
  return _scope.asking;
}

/// The parent judges what runs, and what was kept of what ended: of the rest it holds nothing to judge by.
- (nullable NSString *)whyNoAsk {
  if (_scope.hidden) return @"Conditions narrow a list, and no request is listed yet";
  return self.ofFile || MVNetworkLists(_capturing) ? nil : @"The capture ended, and nothing of it was kept to look in";
}

- (void)keptChanged {
  if (self.sourcesStand) [_sources tell];
}

- (void)takeSpread:(nullable NSDictionary *)told {
  // a time of another capture would leave nothing of this one
  if ([_spread take:[told[@"spread"] isKindOfClass:NSDictionary.class] ? told[@"spread"] : nil]) [self seek];
  [_conditions tell];
}

- (void)turnSpread {
  _spread.away = !_spread.away;
}

- (void)focusSpread {
  if (_spread.hidden) _spread.away = NO;
  [self.window makeFirstResponder:_spread];
}

- (BOOL)validateSpread:(NSMenuItem *)item {
  item.title = MVWord(_spread.hidden ? @"Show Request Density" : @"Hide Request Density");
  item.toolTip = _spread.has ? nil : MVWord(@"It stands over a list of 20 requests or more");
  return _spread.has;
}

- (void)act:(NSString *)name field:(NSDictionary<NSString *, NSString *> *)field {
  if ([name isEqual:@"networkColumn"]) {
    if (![_list addColumn:MVNetworkOwnKey(field)]) [self foot:@{@"ok": @NO, @"text": @"A list takes 12 columns of your own. Remove one first"}];
    return;
  }
  if (self.whyNoAsk) return;
  [_conditions take:field];
}

@end
