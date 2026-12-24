// What the hub's rows say of a device an agent holds: in use, by whom and as what, whole on a line of its own, and Side by
// Side asking for the windows of those it holds.
#import "HubParts.h"
#import "List.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

/// The same colour as drawn: one that follows the look is a new object each time it is asked for.
static BOOL same(NSColor *one, NSColor *other) {
  return [[one colorUsingColorSpace:NSColorSpace.sRGBColorSpace] isEqual:[other colorUsingColorSpace:NSColorSpace.sRGBColorSpace]];
}

/// The agent's own colour, as over a device it drives, on one that runs and that an agent holds; one another command holds,
/// one shut down and one free keep theirs, and a person who asks for more than colour reads the agent's mark.
static void checkDots(NSDictionary *held) {
  NSMutableDictionary *command = [held mutableCopy], *off = [held mutableCopy], *free = [held mutableCopy];
  command[@"held"] = @{@"by": @"appdyno test"};
  off[@"state"] = @"stopped";
  free[@"held"] = nil;
  MVRow *agent = MVDeviceRow(held);
  MVCheck(@"held: a device an agent holds has the agent's colour and mark, one another command holds and one free the green of one that runs", same(agent.dot, MVAgent()) && !same(MVAgent(), MVGreen()) && [agent.dotShape isEqual:@"sparkles"] && same(MVDeviceRow(command).dot, MVGreen()) && same(MVDeviceRow(free).dot, MVGreen()) && !MVDeviceRow(off).dot, agent.dotShape);
}

/// What a row says of a device an agent holds, and Side by Side, which asks for the windows of those that run.
static void checkHeld(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableDictionary *ios = [MVHubDevice(@"sim", @"simulator", @"running") mutableCopy], *android = [MVHubDevice(@"emu", @"emulator", @"running") mutableCopy];
  ios[@"held"] = @{@"by": @"appdyno mcp",
                   @"as": @"ios",
                   @"selected": @YES};
  android[@"held"] = @{@"by": @"appdyno mcp", @"as": @"android"};
  [hub show:@{@"devices": @[ios, android, MVHubDevice(@"other", @"simulator", @"running")],
              @"kinds": @[@{@"kind": @"emulator"}, @{@"kind": @"simulator"}]}];
  NSString *said = MVHubRowTitled(hub, @"sim").detail;
  MVCheck(@"held: a device an agent holds says it is in use, the name it gave it, and which is its default", [said containsString:MVFormat(@"Agent: %@ (default)", @[@"ios"])] && [MVHubRowTitled(hub, @"emu").detail containsString:MVFormat(@"Agent: %@", @[@"android"])] && ![MVHubRowTitled(hub, @"other").detail containsString:MVFormat(@"In use by %@", @[@""])], said);
  NSString *help = MVHubRowTitled(hub, @"sim").help;
  MVCheck(@"held: under the pointer the row says it in whole words", [help containsString:MVFormat(@"In use by an agent as %@, its default", @[@"ios"])], help);
  checkDots(ios);
  // the bar's line is cut at its end where the window is small: who holds the device is said first, its system after
  ios[@"name"] = @"iPhone 17 Pro Max (iOS 27.2)";
  NSString *line = MVDeviceRow(ios).detail;
  MVCheck(@"held: the bar over a device says who holds it before its system and model", [line hasPrefix:MVFormat(@"Agent: %@ (default)", @[@"ios"])] && [line containsString:@"iOS 27.2"], line);
  NSArray<NSDictionary *> *kept = MVHubKeepSaid();
  [hub sideBySide:nil];
  NSArray *serials = [MVHubAsked(@"side").lastObject objectForKey:@"serials"];
  MVCheck(@"held: Side by Side asks for the windows of the devices an agent holds, and of no other", [serials isEqual:@[@"emu", @"sim"]] || [serials isEqual:@[@"sim", @"emu"]], [kept description]);
  MVTapEmits(nil);
}

/// Who holds a device stands on a line of its own beneath how it stands, whole at the window's first size in each language,
/// an agent's server said as an agent; VoiceOver hears both, read where they are carried, the line's own text field.
static void checkHeldWhole(void) {
  NSMutableArray<NSString *> *said = [NSMutableArray array], *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = MVOpenHub(NO);
    NSMutableDictionary *plain = [MVHubDevice(@"iPhone 17 Pro Max (iOS 27.2)", @"simulator", @"running") mutableCopy], *named = [MVHubDevice(@"Pixel 9 Pro XL", @"emulator", @"running") mutableCopy];
    plain[@"held"] = @{@"by": @"appdyno mcp"};
    named[@"held"] = @{@"by": @"appdyno mcp",
                       @"as": @"android",
                       @"selected": @YES};
    [hub show:@{@"devices": @[plain, named],
                @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
    [hub.room.window setContentSize:NSMakeSize(1240, 820)];
    [hub.room.window layoutIfNeeded];
    MVPump(0.2);
    MVList *list = [hub valueForKey:@"_list"];
    NSTableView *table = [list valueForKey:@"_table"];
    for (NSDictionary *one in @[plain, named]) {
      NSInteger at = (NSInteger)[list.rows indexOfObject:MVHubRowTitled(hub, MVNamedParts(one[@"name"])[0])];
      MVRowCell *cell = at < table.numberOfRows ? [table viewAtColumn:0 row:at makeIfNecessary:YES] : nil;
      NSTextField *beneath = cell.subtitle;
      NSString *heard = beneath.accessibilityValue, *how = MVWord(@"Running"), *who = one == plain ? MVWord(@"In use by an agent") : MVFormat(@"Agent: %@ (default)", @[@"android"]);
      NSMutableArray<NSString *> *wide = [NSMutableArray array];
      for (NSString *line in [heard componentsSeparatedByString:@"\n"]) [wide addObject:[NSString stringWithFormat:@"%.0f", [line sizeWithAttributes:@{NSFontAttributeName: beneath.font}].width]];
      BOOL inside = NSContainsRect(NSInsetRect(cell.bounds, -0.5, -0.5), [beneath convertRect:beneath.bounds toView:cell]) && [beneath.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(beneath.frame), 10000)].height <= NSHeight(beneath.frame) + 1;
      if (!inside || ![heard containsString:how] || ![heard hasSuffix:[@"\n" stringByAppendingString:who]] || [heard containsString:@"appdyno mcp"]) [wrong addObject:heard ?: @"none"];
      [said addObject:[NSString stringWithFormat:@"%@ “%@” as %@, lines %@ pt in %.0f of a row %.0f by %.0f", beneath.accessibilityRole, heard, inside ? @"whole" : @"cut", [wide componentsJoinedByString:@" and "], NSWidth(beneath.frame), NSWidth(cell.frame), NSHeight(cell.frame)]];
    }
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"held: who holds a device stands whole on a line of its own at the window's first size, in English and Turkish, and VoiceOver hears how it stands and who holds it", !wrong.count && said.count == 4, [said componentsJoinedByString:@"; "]);
}

void MVCheckHubHeld(void) {
  checkHeld();
  checkHeldWhole();
}
