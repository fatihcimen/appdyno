// A device's features, on or off, from the hub: the sheet that shows them, and what it asks of the parent.
#import "HubParts.h"
#import "List.h"
#import "Viewer.h"
#import "Words.h"

@implementation MVHub (Lighter)

- (NSMenuItem *)lighterItem:(SEL)action {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(@"Lighter…") action:action keyEquivalent:@""];
  item.identifier = @"lighter";
  item.target = self;
  return item;
}

- (void)lighterClicked:(id)sender {
  [self askLighterOf:[self deviceKeyed:_menuKey]];
}

- (void)lighterShown:(id)sender {
  [self askLighterOf:_shown];
}

/// The sheet stands at once, and reads how each feature stands on the device meanwhile.
- (void)askLighterOf:(nullable NSDictionary *)device {
  NSString *known = device[@"id"];
  if (!known || [device[@"kind"] isEqual:@"phone"] || _window.attachedSheet || _asking.opening) return;
  _lighter = [[MVLighterSheet alloc] initWithDevice:device];
  __weak MVHub *weak = self;
  _lighter.onSave = ^(NSArray<NSString *> *on, NSArray<NSString *> *off) {
    [weak askFeatures:@{@"id": known, @"on": on, @"off": off}];
  };
  [_lighter standIn:_window];
  [self askFeatures:@{@"id": known}];
}

- (void)askFeatures:(NSDictionary *)of {
  _lighterAsk = NSUUID.UUID.UUIDString;
  NSMutableDictionary *ask = [@{@"op": @"hub", @"action": @"features", @"ask": _lighterAsk} mutableCopy];
  [ask addEntriesFromDictionary:of];
  MVEmit(ask);
}

/// An answer that comes after its sheet has gone, or for what was asked before, is none of this one's: a read's that came
/// after Save closed the sheet as if it were saved.
- (void)heardFeatures:(NSDictionary *)features {
  if (_lighter.standing && [features[@"ask"] isEqual:_lighterAsk]) [_lighter heard:features];
}

@end
