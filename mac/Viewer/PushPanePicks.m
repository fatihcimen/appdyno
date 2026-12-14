// What a test does to the Push pane as a person would: an app chosen from the chevron's menu and a type from its pop-up,
// and a form filled, the type chosen by the op's name.
#import "PushPane.h"

@implementation MVPushPane (Picks)

- (NSDictionary *)pick:(NSDictionary *)what {
  NSMutableDictionary *said = [@{@"op": @"picked"} mutableCopy];
  if ([what[@"app"] isKindOfClass:NSString.class]) {
    NSMenu *menu = self.appMenu;
    NSInteger at = [menu indexOfItemWithRepresentedObject:what[@"app"]];
    if (at >= 0) [menu performActionForItemAtIndex:at];
    said[@"app"] = @(at >= 0);
  }
  if ([what[@"type"] isKindOfClass:NSString.class]) {
    NSInteger at = -1;
    for (NSInteger i = 0; i < _type.numberOfItems; i++)
      if ([[_type itemAtIndex:i].representedObject[@"type"] isEqual:what[@"type"]]) at = i;
    BOOL enabled = at >= 0 && [_type itemAtIndex:at].enabled;
    if (enabled) {
      [_type selectItemAtIndex:at];
      [_type sendAction:_type.action to:_type.target];
    }
    said[@"type"] = @(enabled);
  }
  return said;
}

- (void)fill:(NSDictionary<NSString *, NSString *> *)fields {
  if (fields[@"app"]) {
    [self showApp:fields[@"app"]];
    _appPicked = YES;
  }
  for (NSInteger i = 0; i < _type.numberOfItems; i++)
    if ([[_type itemAtIndex:i].representedObject[@"type"] isEqual:fields[@"type"]]) {
      [_type selectItemAtIndex:i];
      _typePicked = YES;
    }
  [self typeChosen:nil];
  for (NSString *name in _inputs) _inputs[name].stringValue = fields[name] ?: @"";
  if (fields[@"kind"]) [self chooseKind:fields[@"kind"]];
  [self sayToken];
  _token.stringValue = fields[@"token"] ?: @"";
  [self appChanged];
}

@end
