// The device a hub place acts on, chosen at its head: a pop-up of the devices the hub lists, the one it acts on checked.
#import "HubParts.h"
#import "Words.h"

NSPopUpButton *MVDeviceChoice(id target, SEL action) {
  NSPopUpButton *choice = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
  choice.identifier = @"deviceChoice";
  choice.accessibilityLabel = MVWord(@"Device");
  choice.target = target;
  choice.action = action;
  // what may be chosen is said by each item, not by a responder
  choice.autoenablesItems = NO;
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

void MVFillDeviceChoice(NSPopUpButton *choice, NSArray<NSDictionary *> *devices, NSDictionary *_Nullable chosen, BOOL (^_Nullable may)(NSDictionary *device)) {
  NSMenu *menu = choice.menu;
  // each device's row once: its title is counted, then worn
  NSMutableArray<MVRow *> *rows = [NSMutableArray arrayWithCapacity:devices.count];
  NSCountedSet<NSString *> *titles = [NSCountedSet set];
  for (NSDictionary *device in devices) {
    MVRow *row = MVDeviceRow(device);
    [rows addObject:row];
    [titles addObject:row.title ?: @""];
  }
  // the item said where none is chosen, or one no longer listed, stands first, and is not to be chosen
  NSMenuItem *none = menu.numberOfItems && ![menu itemAtIndex:0].representedObject ? [menu itemAtIndex:0] : nil;
  NSInteger first = none ? 1 : 0;
  NSMenuItem *picked = nil;
  for (NSUInteger at = 0; at < devices.count; at++) {
    NSDictionary *device = devices[at];
    MVRow *row = rows[at];
    // two of one name, as two simulators of one model, by what is beneath each name
    NSString *title = [titles countForObject:row.title ?: @""] > 1 && row.detail.length ? [NSString stringWithFormat:@"%@ — %@", row.title, row.detail] : row.title ?
                                                                                                                                                                    : @"";
    // the items there are, each told its device as the list now has it: not emptied and made again each time the hub
    // tells its list, and not by the button's own adding, which keeps one item of a title, and two devices may share one
    NSInteger index = first + (NSInteger)at;
    NSMenuItem *item = index < menu.numberOfItems ? [menu itemAtIndex:index] : [menu addItemWithTitle:title action:NULL keyEquivalent:@""];
    item.representedObject = device;
    dress(item, title, row.detail, markOf(device), !may || may(device));
    if (chosen && [device[@"id"] isEqual:chosen[@"id"]]) picked = item;
  }
  while (menu.numberOfItems > first + (NSInteger)devices.count) [menu removeItemAtIndex:menu.numberOfItems - 1];
  if (picked && none) [menu removeItem:none];
  if (!picked && !none) {
    none = [[NSMenuItem alloc] initWithTitle:MVWord(@"No device chosen") action:NULL keyEquivalent:@""];
    none.enabled = NO;
    [menu insertItem:none atIndex:0];
  }
  picked = picked ?: none;
  if (choice.selectedItem != picked) [choice selectItem:picked];
}
