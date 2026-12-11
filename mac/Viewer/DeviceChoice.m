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

void MVFillDeviceChoice(NSPopUpButton *choice, NSArray<NSDictionary *> *devices, NSDictionary *_Nullable chosen, BOOL (^_Nullable may)(NSDictionary *device)) {
  [choice removeAllItems];
  NSCountedSet<NSString *> *titles = [NSCountedSet set];
  for (NSDictionary *device in devices) [titles addObject:MVDeviceRow(device).title ?: @""];
  NSMenuItem *picked = nil;
  for (NSDictionary *device in devices) {
    MVRow *row = MVDeviceRow(device);
    // two of one name, as two simulators of one model, by what is beneath each name
    NSString *title = [titles countForObject:row.title ?: @""] > 1 && row.detail.length ? [NSString stringWithFormat:@"%@ — %@", row.title, row.detail] : row.title ?
                                                                                                                                                                    : @"";
    // not by the button's own: it keeps one item of a title, and two devices may share one
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:NULL keyEquivalent:@""];
    item.representedObject = device;
    item.toolTip = row.detail;
    item.image = [NSImage imageWithSystemSymbolName:MVDeviceSymbol(device) accessibilityDescription:nil];
    item.enabled = !may || may(device);
    [choice.menu addItem:item];
    if (chosen && [device[@"id"] isEqual:chosen[@"id"]]) picked = item;
  }
  if (!picked) {
    // none chosen, or one no longer listed: said first, and not to be chosen
    picked = [[NSMenuItem alloc] initWithTitle:MVWord(@"No device chosen") action:NULL keyEquivalent:@""];
    picked.enabled = NO;
    [choice.menu insertItem:picked atIndex:0];
  }
  [choice selectItem:picked];
}
