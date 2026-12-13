// The device a hub place acts on, chosen at its head: a pop-up of the devices the hub lists, the one it acts on checked.
#import "HubParts.h"
#import "Words.h"
#import <objc/runtime.h>

/// What a device pop-up lists, kept for its menu: closed, the pop-up holds the one item it shows, and every device as its
/// menu opens. Thirty items made it measure thirty as its page first stood, 15 ms of the pass that brought Tools, and as
/// much each time a page with one came back.
@interface MVDeviceList : NSObject <NSMenuDelegate>
@property(nonatomic, weak) NSPopUpButton *choice;
@property(nonatomic, copy) NSArray<NSDictionary *> *devices;
@property(nonatomic, copy, nullable) NSDictionary *chosen;
@property(nonatomic, copy, nullable) BOOL (^may)(NSDictionary *device);
/// Its menu stands open, and a list told now is listed whole.
@property(nonatomic) BOOL open;
- (void)fillWhole:(BOOL)whole;
@end

static const void *kList = &kList;

NSPopUpButton *MVDeviceChoice(id target, SEL action) {
  NSPopUpButton *choice = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
  choice.identifier = @"deviceChoice";
  choice.accessibilityLabel = MVWord(@"Device");
  choice.target = target;
  choice.action = action;
  // what may be chosen is said by each item, not by a responder
  choice.autoenablesItems = NO;
  MVDeviceList *list = [MVDeviceList new];
  list.choice = choice;
  list.devices = @[];
  // the pop-up keeps its list, and its menu asks it: a menu holds its delegate weakly
  objc_setAssociatedObject(choice, kList, list, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  choice.menu.delegate = list;
  [list fillWhole:NO];
  return choice;
}

/// One image of each device's mark, worn by every item of it: an image made for each item was each one's to find in the
/// system's symbols, thirty in each of two pop-ups each time the hub told its list, 2.9 ms of a change in its sidebar.
static NSImage *_Nullable markOf(NSDictionary *device) {
  static NSMutableDictionary<NSString *, NSImage *> *marks;
  marks = marks ?: [NSMutableDictionary dictionary];
  NSString *symbol = MVDeviceSymbol(device);
  if (!marks[symbol]) marks[symbol] = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:nil];
  return marks[symbol];
}

/// An item told what differs, and only that: each change is one more for the menu to say and the pop-up to measure.
static void dress(NSMenuItem *item, NSString *title, NSString *_Nullable tip, NSImage *_Nullable image, BOOL enabled) {
  if (![item.title isEqual:title]) item.title = title;
  if (item.toolTip != tip && ![item.toolTip isEqual:tip]) item.toolTip = tip;
  if (item.image != image) item.image = image;
  if (item.enabled != enabled) item.enabled = enabled;
}

@implementation MVDeviceList

- (void)fillWhole:(BOOL)whole {
  NSPopUpButton *choice = self.choice;
  NSMenu *menu = choice.menu;
  NSDictionary *chosen = nil;
  for (NSDictionary *device in self.devices)
    if (self.chosen && [device[@"id"] isEqual:self.chosen[@"id"]]) chosen = device;
  NSArray<NSDictionary *> *listed = whole ? self.devices : chosen ? @[chosen]
                                                                  : @[];
  // every device's title is counted, for two of one name; a row is made for those listed alone
  NSMutableArray<MVRow *> *rows = [NSMutableArray arrayWithCapacity:listed.count];
  NSCountedSet<NSString *> *titles = [NSCountedSet set];
  for (NSDictionary *device in self.devices) {
    MVRow *row = MVDeviceRow(device);
    if (whole || device == chosen) [rows addObject:row];
    [titles addObject:row.title ?: @""];
  }
  // the item said where none is chosen, or one no longer listed, stands first, and is not to be chosen
  NSMenuItem *none = menu.numberOfItems && ![menu itemAtIndex:0].representedObject ? [menu itemAtIndex:0] : nil;
  NSInteger first = none ? 1 : 0;
  NSMenuItem *picked = nil;
  for (NSUInteger at = 0; at < listed.count; at++) {
    NSDictionary *device = listed[at];
    MVRow *row = rows[at];
    // two of one name, as two simulators of one model, by what is beneath each name
    NSString *title = [titles countForObject:row.title ?: @""] > 1 && row.detail.length ? [NSString stringWithFormat:@"%@ — %@", row.title, row.detail] : row.title ?
                                                                                                                                                                    : @"";
    // the items there are, each told its device as the list now has it: not emptied and made again each time the hub
    // tells its list, and not by the button's own adding, which keeps one item of a title, and two devices may share one
    NSInteger index = first + (NSInteger)at;
    NSMenuItem *item = index < menu.numberOfItems ? [menu itemAtIndex:index] : [menu addItemWithTitle:title action:NULL keyEquivalent:@""];
    item.representedObject = device;
    dress(item, title, row.detail, markOf(device), !self.may || self.may(device));
    if (device == chosen) picked = item;
  }
  while (menu.numberOfItems > first + (NSInteger)listed.count) [menu removeItemAtIndex:menu.numberOfItems - 1];
  if (picked && none) [menu removeItem:none];
  if (!picked && !none) {
    none = [[NSMenuItem alloc] initWithTitle:MVWord(@"No device chosen") action:NULL keyEquivalent:@""];
    none.enabled = NO;
    [menu insertItem:none atIndex:0];
  }
  picked = picked ?: none;
  if (choice.selectedItem != picked) [choice selectItem:picked];
}

/// Asked as the menu is about to open, by a click, a key or VoiceOver: every device, the one shown checked.
- (void)menuNeedsUpdate:(NSMenu *)menu {
  [self fillWhole:YES];
}

- (void)menuWillOpen:(NSMenu *)menu {
  self.open = YES;
}

/// Shut, the pop-up holds again the one it shows, once the item chosen, if one was, has been acted on.
- (void)menuDidClose:(NSMenu *)menu {
  self.open = NO;
  __weak MVDeviceList *weak = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!weak.open) [weak fillWhole:NO];
  });
}

@end

void MVFillDeviceChoice(NSPopUpButton *choice, NSArray<NSDictionary *> *devices, NSDictionary *_Nullable chosen, BOOL (^_Nullable may)(NSDictionary *device)) {
  MVDeviceList *list = objc_getAssociatedObject(choice, kList);
  list.devices = devices;
  list.chosen = chosen;
  list.may = may;
  [list fillWhole:list.open];
}
