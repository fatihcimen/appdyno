#import "MenuDevices.h"
#import "../Viewer/Words.h"

/// The most of an agent's reason a menu shows: the whole of it is under the pointer, and in the strip under the device.
static const NSUInteger kReasonShown = 36;

static NSDictionary *_Nullable dictionaryIn(NSDictionary *device, NSString *key) {
  return [device[key] isKindOfClass:NSDictionary.class] ? device[key] : nil;
}

static NSString *_Nullable wordsIn(NSDictionary *_Nullable said, NSString *key) {
  return [said[key] isKindOfClass:NSString.class] ? said[key] : nil;
}

static BOOL taken(NSDictionary *device) {
  return [device[@"taken"] isEqual:@YES];
}

/// An agent asks the person for something there, or the phone itself waits for them.
static BOOL needsPerson(NSDictionary *device) {
  return dictionaryIn(device, @"asks") || wordsIn(device, @"need");
}

/// What a person has to do there, whole.
static NSString *reasonOn(NSDictionary *device) {
  NSString *asked = wordsIn(dictionaryIn(device, @"asks"), @"reason");
  return asked ?: MVSentence(wordsIn(device, @"need") ?: @"Needs you");
}

/// Whose the device is now: the person's, else an agent's by its client's name or another command's, else how a phone is
/// joined to this Mac.
static NSString *_Nullable stateOf(NSDictionary *device) {
  if (taken(device)) return MVWord(@"You have it");
  NSDictionary *held = dictionaryIn(device, @"held");
  if (!held) return wordsIn(device, @"link");
  NSString *command = wordsIn(held, @"by");
  return wordsIn(held, @"client") ?: [command isEqual:@"appdyno mcp"] ? MVCapitalized(MVWord(@"an agent"))
                                                                      : command;
}

static NSImage *_Nullable symbolIn(NSString *shape, NSColor *color) {
  return [[NSImage imageWithSystemSymbolName:shape accessibilityDescription:nil] imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPaletteColors:@[color]]];
}

/// Its mark, by the shapes and colours its row in the hub has.
static NSImage *_Nullable markOf(NSDictionary *device) {
  if (dictionaryIn(device, @"asks")) return symbolIn(@"hand.raised.fill", NSColor.systemOrangeColor);
  if (wordsIn(device, @"need")) return symbolIn(@"exclamationmark.triangle.fill", NSColor.systemOrangeColor);
  if (taken(device)) return symbolIn(@"person.fill", NSColor.controlAccentColor);
  if ([dictionaryIn(device, @"held")[@"by"] isEqual:@"appdyno mcp"]) return symbolIn(@"sparkles", NSColor.systemPurpleColor);
  NSImage *phone = [device[@"kind"] isEqual:@"emulator"] ? symbolIn(@"smartphone", NSColor.secondaryLabelColor) : nil;
  // a Mac whose symbols have no such phone shows the other
  return phone ?: symbolIn(@"iphone", NSColor.secondaryLabelColor);
}

/// A heading over the items after it, which no click takes.
static void addHeading(NSMenu *menu, NSString *title) {
  if (@available(macOS 14, *)) [menu addItem:[NSMenuItem sectionHeaderWithTitle:title]];
  else [menu addItemWithTitle:title action:nil keyEquivalent:@""];
}

static void addDevice(NSMenu *menu, NSDictionary *device, NSString *_Nullable state, id target, SEL open) {
  NSString *name = wordsIn(device, @"name") ?: device[@"serial"];
  NSMenuItem *item = [menu addItemWithTitle:name action:open keyEquivalent:@""];
  item.target = target;
  item.representedObject = device[@"serial"];
  item.image = markOf(device);
  if (needsPerson(device)) item.toolTip = reasonOn(device);
  if (!state.length) return;
  // the system draws what stands at the right where it can, and says it to VoiceOver; before macOS 14 it follows the name
  if (@available(macOS 14, *)) item.badge = [[NSMenuItemBadge alloc] initWithString:state];
  else item.title = [NSString stringWithFormat:@"%@ · %@", name, state];
}

static NSString *shortened(NSString *words) {
  if (words.length <= kReasonShown) return words;
  NSRange kept = [words rangeOfComposedCharacterSequencesForRange:NSMakeRange(0, kReasonShown - 1)];
  return [[[words substringWithRange:kept] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet] stringByAppendingString:@"…"];
}

void MVAddDevices(NSMenu *menu, NSArray<NSDictionary *> *devices, id target, SEL open, SEL back) {
  NSMutableArray<NSDictionary *> *needs = [NSMutableArray array], *others = [NSMutableArray array];
  // an agent's request stands before a phone's own need: the agent waits
  for (NSDictionary *device in devices)
    if (dictionaryIn(device, @"asks")) [needs addObject:device];
  for (NSDictionary *device in devices)
    if (!dictionaryIn(device, @"asks")) [needsPerson(device) ? needs : others addObject:device];
  if (needs.count) addHeading(menu, MVWord(@"Needs You"));
  for (NSDictionary *device in needs) addDevice(menu, device, shortened(reasonOn(device)), target, open);
  if (others.count) addHeading(menu, MVWord(@"Devices"));
  for (NSDictionary *device in others) addDevice(menu, device, stateOf(device), target, open);
  for (NSDictionary *device in devices) {
    if (!taken(device)) continue;
    NSMenuItem *item = [menu addItemWithTitle:MVFormat(@"Hand Back %@", @[wordsIn(device, @"name") ?: device[@"serial"]]) action:back keyEquivalent:@""];
    item.target = target;
    item.representedObject = device[@"serial"];
  }
}

NSString *MVNameOf(NSString *serial, NSArray<NSDictionary *> *devices) {
  for (NSDictionary *device in devices)
    if ([device[@"serial"] isEqual:serial]) return wordsIn(device, @"name") ?: serial;
  return serial;
}

NSDictionary *MVAskedOn(NSArray<NSDictionary *> *devices) {
  for (NSDictionary *device in devices)
    if (dictionaryIn(device, @"asks")) return device;
  return nil;
}

NSImage *MVItemIcon(NSDictionary *asked) {
  NSImage *plain = [NSImage imageNamed:@"menuTemplate"];
  plain.template = YES;
  plain.accessibilityDescription = @"Appdyno";
  if (!plain || !asked) return plain;
  NSImage *hand = [[NSImage imageWithSystemSymbolName:@"hand.raised.fill" accessibilityDescription:nil] imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPointSize:11 weight:NSFontWeightSemibold]];
  NSSize size = plain.size, small = hand.size;
  NSImage *both = [NSImage imageWithSize:NSMakeSize(size.width + 2 + small.width, size.height)
                                 flipped:NO
                          drawingHandler:^BOOL(__unused NSRect whole) {
                            [plain drawInRect:NSMakeRect(0, 0, size.width, size.height)];
                            [hand drawInRect:NSMakeRect(size.width + 2, (size.height - small.height) / 2, small.width, small.height)];
                            return YES;
                          }];
  both.template = YES;
  NSString *client = wordsIn(dictionaryIn(asked, @"asks"), @"client") ?: MVWord(@"An AI client");
  both.accessibilityDescription = [NSString stringWithFormat:@"Appdyno: %@", MVFormat(@"%@ needs you", @[client])];
  return both;
}

dispatch_source_t MVWatchFolder(NSString *folder, void (^changed)(BOOL gone)) {
  int at = open(folder.fileSystemRepresentation, O_EVTONLY);
  if (at < 0) return nil;
  dispatch_source_t source = dispatch_source_create(DISPATCH_SOURCE_TYPE_VNODE, (uintptr_t)at, DISPATCH_VNODE_WRITE | DISPATCH_VNODE_DELETE | DISPATCH_VNODE_RENAME, dispatch_get_main_queue());
  __weak dispatch_source_t weak = source;
  dispatch_source_set_event_handler(source, ^{
    dispatch_source_t heard = weak;
    if (!heard) return;
    BOOL gone = (dispatch_source_get_data(heard) & (DISPATCH_VNODE_DELETE | DISPATCH_VNODE_RENAME)) != 0;
    if (gone) dispatch_source_cancel(heard);
    changed(gone);
  });
  dispatch_source_set_cancel_handler(source, ^{
    close(at);
  });
  dispatch_resume(source);
  return source;
}

NSString *MVItemLine(NSMenuItem *item) {
  if (@available(macOS 14, *))
    if (item.badge.stringValue) return [NSString stringWithFormat:@"%@\t%@", item.title, item.badge.stringValue];
  return item.title;
}
