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
  [self askLighterOf:[self deviceKeyed:_list.clickedKey]];
}

- (void)lighterShown:(id)sender {
  [self askLighterOf:_shown];
}

/// The sheet stands at once, and reads how each feature stands on the device meanwhile.
- (void)askLighterOf:(nullable NSDictionary *)device {
  NSString *known = device[@"id"];
  if (!known || [device[@"kind"] isEqual:@"phone"] || _window.attachedSheet || _asking.opening) return;
  _lighter = [[MVLighterSheet alloc] initWithDevice:device];
  _lighterOf = known;
  _lighter.onSave = ^(NSArray<NSString *> *on, NSArray<NSString *> *off) {
    MVEmit(@{@"op": @"hub", @"action": @"features", @"id": known, @"on": on, @"off": off});
  };
  [_lighter standIn:_window];
  MVEmit(@{@"op": @"hub", @"action": @"features", @"id": known});
}

/// An answer that comes after its sheet has gone, or for another device's, is none of this one's.
- (void)heardFeatures:(NSDictionary *)features {
  if (_lighter.standing && [features[@"id"] isEqual:_lighterOf]) [_lighter heard:features];
}

@end
