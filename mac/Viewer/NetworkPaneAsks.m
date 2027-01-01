// What a person asks of the Network window's requests field by field, as the pane has it: where a condition is asked
// from, why none can be now, and what is made of a header or a value of a body they see.
#import "NetworkOwn.h"
#import "NetworkSources.h"
#import "NetworkWhere.h"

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

- (void)act:(NSString *)name field:(NSDictionary<NSString *, NSString *> *)field {
  if ([name isEqual:@"networkColumn"]) {
    if (![_list addColumn:MVNetworkOwnKey(field)]) [self foot:@{@"ok": @NO, @"text": @"A list takes 12 columns of your own. Remove one first"}];
    return;
  }
  if (self.whyNoAsk) return;
  [_conditions take:field];
}

@end
