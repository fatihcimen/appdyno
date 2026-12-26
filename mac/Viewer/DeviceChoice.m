// The device a hub place acts on, chosen at its head: a pop-up of the devices the hub lists, the one it acts on checked.
#import "HubParts.h"
#import "Words.h"
#import <objc/runtime.h>

/// A device pop-up stands as wide as its widest item, as AppKit stands one that holds them all, though closed it holds
/// one: choosing another moves neither its edge nor its arrows, nor what stands beside it.
@interface MVDevicePopUp : NSPopUpButton
/// The width of its widest item standing alone in a pop-up, as AppKit measures it; none while it holds them all.
@property(nonatomic) CGFloat wide;
@end

@implementation MVDevicePopUp

- (NSSize)intrinsicContentSize {
  NSSize size = [super intrinsicContentSize];
  size.width = MAX(size.width, self.wide);
  return size;
}

@end

/// What a device pop-up lists, kept for its menu: closed, the pop-up holds the one item it shows, and every device as its
/// menu opens. Thirty items made it measure thirty as its page first stood, 15 ms of the pass that brought Tools, and as
/// much each time a page with one came back.
@interface MVDeviceList : NSObject <NSMenuDelegate>
@property(nonatomic, weak) MVDevicePopUp *choice;
@property(nonatomic, copy) NSArray<NSDictionary *> *devices;
@property(nonatomic, copy, nullable) NSDictionary *chosen;
@property(nonatomic, copy, nullable) BOOL (^may)(NSDictionary *device);
/// Its menu stands open, and a list told now is listed whole.
@property(nonatomic) BOOL open;
/// Each title's words in the pop-up's font, and the widest of each mark as AppKit measures it alone, each once while
/// it is listed: titles change seldom, lists often.
@property(nonatomic) NSMutableDictionary<NSString *, NSNumber *> *widths, *alone;
- (void)fillWhole:(BOOL)whole;
@end

static const void *kList = &kList;

NSPopUpButton *MVDeviceChoice(id target, SEL action) {
  MVDevicePopUp *choice = [[MVDevicePopUp alloc] initWithFrame:NSZeroRect pullsDown:NO];
  choice.identifier = @"deviceChoice";
  choice.accessibilityLabel = MVWord(@"Device");
  choice.target = target;
  choice.action = action;
  // what may be chosen is said by each item, not by a responder
  choice.autoenablesItems = NO;
  MVDeviceList *list = [MVDeviceList new];
  list.choice = choice;
  list.devices = @[];
  list.widths = [NSMutableDictionary dictionary];
  list.alone = [NSMutableDictionary dictionary];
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

/// How wide a pop-up stands that holds this one item, as AppKit measures it, its rounding with it.
static CGFloat standsAlone(NSFont *font, NSString *title, NSImage *_Nullable mark) {
  NSPopUpButton *probe = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
  probe.font = font;
  [probe addItemWithTitle:title];
  probe.lastItem.image = mark;
  return probe.intrinsicContentSize.width;
}

/// An item told what differs, and only that: each change is one more for the menu to say and the pop-up to measure.
static void dress(NSMenuItem *item, NSString *title, NSString *_Nullable tip, NSImage *_Nullable image, BOOL enabled) {
  if (![item.title isEqual:title]) item.title = title;
  if (item.toolTip != tip && ![item.toolTip isEqual:tip]) item.toolTip = tip;
  if (item.image != image) item.image = image;
  if (item.enabled != enabled) item.enabled = enabled;
}

@implementation MVDeviceList

/// The width of an item's words in the pop-up's font.
- (CGFloat)widthOf:(NSString *)title {
  NSNumber *known = self.widths[title];
  if (!known) self.widths[title] = known = @([title sizeWithAttributes:@{NSFontAttributeName: self.choice.font}].width);
  return known.doubleValue;
}

/// An item's width standing alone in a pop-up, as AppKit measures it: asked of those near the widest alone.
- (CGFloat)aloneOf:(NSString *)title mark:(nullable NSImage *)mark {
  NSString *key = [NSString stringWithFormat:@"%p %@", mark, title];
  NSNumber *known = self.alone[key];
  if (!known) self.alone[key] = known = @(standsAlone(self.choice.font, title, mark));
  return known.doubleValue;
}

- (void)fillWhole:(BOOL)whole {
  MVDevicePopUp *choice = self.choice;
  NSMenu *menu = choice.menu;
  NSDictionary *chosen = nil;
  for (NSDictionary *device in self.devices)
    if (self.chosen && [device[@"id"] isEqual:self.chosen[@"id"]]) chosen = device;
  NSArray<NSDictionary *> *listed = whole ? self.devices : chosen ? @[chosen]
                                                                  : @[];
  // every device's title, each row made once: all are counted, for two of one name, and all measured for the width
  NSMutableArray<MVRow *> *rows = [NSMutableArray arrayWithCapacity:self.devices.count];
  NSCountedSet<NSString *> *counted = [NSCountedSet set];
  for (NSDictionary *device in self.devices) {
    MVRow *row = MVDeviceRow(device);
    [rows addObject:row];
    [counted addObject:row.title ?: @""];
  }
  NSMutableArray<NSString *> *titles = [NSMutableArray arrayWithCapacity:rows.count];
  for (MVRow *row in rows)
    // two of one name, as two simulators of one model, by what is beneath each name
    [titles addObject:[counted countForObject:row.title ?: @""] > 1 && row.detail.length ? [NSString stringWithFormat:@"%@ — %@", row.title, row.detail] : row.title ?
                                                                                                                                                                     : @""];
  // the item said where none is chosen, or one no longer listed, stands first, and is not to be chosen
  NSMenuItem *none = menu.numberOfItems && ![menu itemAtIndex:0].representedObject ? [menu itemAtIndex:0] : nil;
  NSInteger first = none ? 1 : 0;
  NSMenuItem *picked = nil;
  for (NSUInteger at = 0; at < listed.count; at++) {
    NSDictionary *device = listed[at];
    NSUInteger of = whole ? at : [self.devices indexOfObjectIdenticalTo:device];
    MVRow *row = rows[of];
    NSString *title = titles[of];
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
  // the one said where none is chosen counts while it stands
  [self standWide:titles none:picked == none ? none : nil];
}

/// As wide as its widest item, every device's and the one said where none is chosen: closed, as AppKit stands that one
/// alone, which is how wide it stands a pop-up of them all; open, it holds them all and AppKit measures them. Of the
/// items that share a mark, the one of the widest words in its font stands widest, so AppKit measures one of each
/// mark: the words alone stood it up to 2 points off, by its own rounding, and every item measured cost 80 ms for
/// thirty devices of like names. Each is measured alone outside any window, where AppKit rounds to whole points and
/// stands a pop-up a little wider than in a window: 1.5 points wider than it stands them all there, the same whichever
/// device is shown, so that nothing moves.
- (void)standWide:(NSArray<NSString *> *)titles none:(nullable NSMenuItem *)none {
  MVDevicePopUp *choice = self.choice;
  NSMutableArray<NSString *> *all = [titles mutableCopy];
  NSMutableArray *marks = [NSMutableArray array];
  for (NSDictionary *device in self.devices) [marks addObject:markOf(device) ?: NSNull.null];
  if (none) {
    [all addObject:none.title];
    [marks addObject:NSNull.null];
  }
  NSMutableDictionary<NSValue *, NSNumber *> *widestOf = [NSMutableDictionary dictionary];
  for (NSUInteger at = 0; at < all.count; at++) {
    NSValue *mark = [NSValue valueWithNonretainedObject:marks[at]];
    NSNumber *best = widestOf[mark];
    if (!best || [self widthOf:all[at]] > [self widthOf:all[best.unsignedIntegerValue]]) widestOf[mark] = @(at);
  }
  CGFloat wide = 0;
  for (NSNumber *at in widestOf.allValues) {
    id mark = marks[at.unsignedIntegerValue];
    wide = MAX(wide, [self aloneOf:all[at.unsignedIntegerValue] mark:mark == NSNull.null ? nil : mark]);
  }
  // a title no longer listed is let go of
  NSSet<NSString *> *said = [NSSet setWithArray:all];
  for (NSString *title in self.widths.allKeys)
    if (![said containsObject:title]) [self.widths removeObjectForKey:title];
  for (NSString *key in self.alone.allKeys)
    if (![said containsObject:[key substringFromIndex:[key rangeOfString:@" "].location + 1]]) [self.alone removeObjectForKey:key];
  if (choice.numberOfItems > 1) wide = 0;
  if (wide == choice.wide) return;
  choice.wide = wide;
  [choice invalidateIntrinsicContentSize];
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
