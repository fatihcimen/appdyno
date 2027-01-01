// What the room says of the device chosen while it does not stand there, and the empty room's list, under what it says to
// do: what there is to choose, a row each, by the names the sidebar has. A simulator or an emulator that runs is chosen by
// itself, so what stands here is a phone, which nothing touches before a person chooses it, with who drives it, and what is
// shut down. It asks the parent for nothing: it is what the list said.
#import "HubPage.h"
#import "HubParts.h"
#import "List.h"
#import "Words.h"

static const NSUInteger kMost = 4;
static const double kWide = 440;

/// What a movie made by another process is said as: the one stream an iPhone gives is that movie's until it ends.
static NSString *const kRecorded = @"Its screen is being recorded. The picture comes back once that ends.";

static NSString *stateWords(NSDictionary *device) {
  if ([device[@"recorded"] boolValue]) return kRecorded;
  if ([device[@"mirrored"] boolValue]) return @"In a window of its own";
  if ([device[@"state"] isEqual:@"running"]) return @"Running";
  return [device[@"kind"] isEqual:@"phone"] ? @"Shut down" : @"It is shut down. Start it to see its screen, network and speed.";
}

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

- (void)sayRoomOf:(nullable NSDictionary *)device {
  BOOL running = [device[@"state"] isEqual:@"running"], elsewhere = [device[@"mirrored"] boolValue];
  _again.hidden = YES;
  BOOL starting = device && [_starting isEqual:device[@"id"]];
  [_mark paint:device ? MVDeviceSymbol(device) : @"iphone.gen3" color:MVQuietColor()];
  // with nothing chosen the room says what to do, and its button is the way to a phone; a list with nothing in it, once
  // whole, is nothing to choose from
  BOOL none = !device && !_devices.count && self.listWhole;
  // the one page with nothing to show has the app's own face; any other has the symbol of what it speaks of
  BOOL face = none && _dragon.stands;
  if (face) [_dragon read];
  _dragon.hidden = !face;
  _mark.hidden = face;
  _name.stringValue = device ? MVNamedParts(device[@"name"] ?: @"")[0] : MVWord(none ? @"No Devices Yet" : @"Choose a Device");
  NSString *next = none ? @"Make a simulator or an emulator, or connect a phone." : @"Start a simulator or an emulator in the list, or connect a phone.";
  _about.stringValue = MVWord(device ? stateWords(device) : next);
  // one starting says so in the place of its words, as every wait does: its name, and how long once past 3 s
  BOOL waits = starting && !elsewhere;
  if (waits) {
    _starts.words = MVFormat(@"Starting %@…", @[_name.stringValue]);
    _starts.since = _startingSince;
  }
  _starts.hidden = !waits;
  _about.hidden = waits;
  NSString *ends = [device[@"recorded"] boolValue] ? @"Stop Recording" : @"Close That Window";
  _start.title = device ? MVWord(elsewhere ? ends : @"Start") : [self primaryTitle];
  // with no device at all it is the first run's own, whose look nothing after it wears
  _start.begins = !device;
  MVRow *row = device ? MVDeviceRow(device) : nil;
  NSString *title = row ? row.title : MVWord(@"Devices");
  [_bare setName:title about:row.detail];
  [self sayTitle:title];
  // it opens a pane of nothing: one that stands open keeps the way to shut it
  [_bare hideInspectorSwitch:none && ((MVRoomView *)_room).slot.item.collapsed];
  // a phone is a person's to turn on, and its stream in another process is theirs to end as any device's is
  _start.hidden = starting || (!elsewhere && (running || [device[@"kind"] isEqual:@"phone"]));
  _phone.hidden = device || self.primaryConnects;
  NSDictionary *other = !device || running || starting ? nil : [self runningBeside:device];
  _go.hidden = !other;
  if (other) _go.title = MVFormat(@"Go to %@", @[MVNamedParts(other[@"name"] ?: @"")[0]]);
  [self standOffers];
}

/// The first of the list that runs and can stand here now.
- (nullable NSDictionary *)runningBeside:(NSDictionary *)device {
  for (NSDictionary *one in _devices)
    if ([one[@"state"] isEqual:@"running"] && !one[@"need"] && ![one[@"mirrored"] boolValue] && ![one[@"id"] isEqual:device[@"id"]]) return one;
  return nil;
}

- (void)goToRunning:(id)sender {
  NSDictionary *other = _shown ? [self runningBeside:_shown] : nil;
  if (other) [self choose:other[@"id"]];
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
