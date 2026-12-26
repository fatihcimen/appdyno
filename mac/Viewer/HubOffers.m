// The empty room's list, under what it says to do: what there is to choose, a row each, by the names the sidebar has. A
// simulator or an emulator that runs is chosen by itself, so what stands here is a phone, which nothing touches before a
// person chooses it, with who drives it, and what is shut down. It asks the parent for nothing: it is what the list said.
#import "HubPage.h"
#import "HubParts.h"
#import "List.h"
#import "Words.h"

static const NSUInteger kMost = 4;
static const double kWide = 440;

/// A row a click anywhere chooses, its button aside.
@interface MVOfferRow : NSView
@property(nonatomic, copy) dispatch_block_t onClick;
@end

@implementation MVOfferRow
- (void)mouseDown:(NSEvent *)event {
}

- (void)mouseUp:(NSEvent *)event {
  if (NSPointInRect([self convertPoint:event.locationInWindow fromView:nil], self.bounds)) self.onClick();
}
@end

@implementation MVHub (Offers)

- (NSStackView *)offersList {
  _offers = MVPageRows(@[], MVPageWords);
  NSLayoutConstraint *wide = [_offers.widthAnchor constraintEqualToConstant:kWide];
  wide.priority = NSLayoutPriorityDefaultHigh;
  wide.active = YES;
  return _offers;
}

/// What runs before what is shut down, each in the list's own order, but for the one the room's own button starts. One
/// that needs a person has its row at the sidebar's top and its own way there.
- (NSArray<NSDictionary *> *)offered {
  NSMutableArray<NSDictionary *> *up = [NSMutableArray array], *off = [NSMutableArray array];
  NSString *main = [self leanToStart][@"id"];
  for (NSDictionary *device in _devices)
    if (!device[@"need"] && ![device[@"id"] isEqual:main]) [[device[@"state"] isEqual:@"running"] ? up : off addObject:device];
  [up addObjectsFromArray:off];
  return [up subarrayWithRange:NSMakeRange(0, MIN(up.count, kMost))];
}

- (NSView *)offerOf:(NSDictionary *)device row:(MVRow *)said {
  NSTextField *name = MVContentText(said.title, MVStyleBody), *about = MVContentText(said.detail, MVStyleSub);
  about.lineBreakMode = NSLineBreakByTruncatingTail;
  [about setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  BOOL up = [device[@"state"] isEqual:@"running"];
  NSButton *button = MVPlaceButton(up ? @"Choose" : @"Start", [@"offer:" stringByAppendingString:said.key], self, @selector(offerPressed:));
  // each row's says the same: with its device's name to VoiceOver
  button.accessibilityLabel = [NSString stringWithFormat:@"%@, %@", button.title, said.title];
  MVInk *mark = [[MVInk alloc] initWithSymbol:said.symbol color:said.tint size:14];
  NSView *line = MVMarkedRow(mark, name, MVPlaceRow(said.detail.length ? MVPlaceColumn(@[name, about], 1) : name, @[button]));
  MVOfferRow *row = [MVOfferRow new];
  line.translatesAutoresizingMaskIntoConstraints = NO;
  [row addSubview:line];
  for (NSNumber *edge in @[@(NSLayoutAttributeTop), @(NSLayoutAttributeBottom), @(NSLayoutAttributeLeading), @(NSLayoutAttributeTrailing)])
    [NSLayoutConstraint constraintWithItem:line attribute:edge.integerValue relatedBy:NSLayoutRelationEqual toItem:row attribute:edge.integerValue multiplier:1 constant:0].active = YES;
  row.toolTip = said.help;
  __weak MVHub *weak = self;
  NSString *key = said.key;
  row.onClick = ^{
    [weak choose:key];
  };
  return row;
}

- (void)standOffers {
  NSArray<NSDictionary *> *devices = _shown ? @[] : [self offered];
  _offers.hidden = !devices.count;
  NSArray<MVRow *> *said = [self rowsOffered:devices];
  // by its id too: a simulator deleted and made again by the same name is another device
  NSString *drawn = [[[said valueForKey:@"key"] arrayByAddingObjectsFromArray:[said valueForKey:@"help"]] componentsJoinedByString:@"\n"];
  // the list comes again every few seconds, and says the same nearly always
  if (!devices.count || [drawn isEqual:_offersDrawn]) return;
  _offersDrawn = drawn;
  NSMutableArray<NSView *> *rows = [NSMutableArray array];
  [devices enumerateObjectsUsingBlock:^(NSDictionary *device, NSUInteger at, __unused BOOL *stop) {
    [rows addObject:[self offerOf:device row:said[at]]];
  }];
  MVFillPageRows(_offers, rows, MVPageWords);
}

- (NSArray<MVRow *> *)rowsOffered:(NSArray<NSDictionary *> *)devices {
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (NSDictionary *device in devices) [rows addObject:MVListedRow(device)];
  return rows;
}

- (void)offerPressed:(NSButton *)sender {
  NSString *key = [sender.identifier substringFromIndex:@"offer:".length];
  NSDictionary *device = [self deviceKeyed:key];
  [self choose:key];
  if (device && ![device[@"state"] isEqual:@"running"]) [self start:device];
}

@end
