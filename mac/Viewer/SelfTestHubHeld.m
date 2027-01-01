// What the hub's rows say of a device an agent holds: in use, by whom and as what, whole on the row's one line, and Side by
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
  MVCheck(@"held: a device an agent holds says it is in use, the name it gave it, and which is its default", [said containsString:MVFormat(@"Agent: %@", @[MVFormat(@"%@ (default)", @[@"ios"])])] && [MVHubRowTitled(hub, @"emu").detail containsString:MVFormat(@"Agent: %@", @[@"android"])] && ![MVHubRowTitled(hub, @"other").detail containsString:MVFormat(@"In use by %@", @[@""])], said);
  NSString *help = MVHubRowTitled(hub, @"sim").help;
  MVCheck(@"held: under the pointer the row says it in whole words", [help containsString:MVFormat(@"In use by %@ as %@, its default", @[MVWord(@"an agent"), @"ios"])], help);
  checkDots(ios);
  // the bar's line is cut at its end where the window is small: who holds the device is said first, its system after
  ios[@"name"] = @"iPhone 17 Pro Max (iOS 27.2)";
  NSString *line = MVDeviceRow(ios).detail;
  MVCheck(@"held: the bar over a device says who holds it before its system and model", [line hasPrefix:MVFormat(@"Agent: %@", @[MVFormat(@"%@ (default)", @[@"ios"])])] && [line containsString:@"iOS 27.2"], line);
  NSArray<NSDictionary *> *kept = MVHubKeepSaid();
  [hub sideBySide:nil];
  NSArray *serials = [MVHubAsked(@"side").lastObject objectForKey:@"serials"];
  MVCheck(@"held: Side by Side asks for the windows of the devices an agent holds, and of no other", [serials isEqual:@[@"emu", @"sim"]] || [serials isEqual:@[@"sim", @"emu"]], [kept description]);
  MVTapEmits(nil);
}

/// A client whose check could not read a device that runs: its row says so, with the mark of what wants a look, until the
/// device itself has something nearer to say.
static void checkUnread(void) {
  NSMutableDictionary *device = [MVHubDevice(@"iPhone 17 (iOS 27.2)", @"simulator", @"running") mutableCopy];
  device[@"unread"] = @"Acme Agent";
  MVRow *row = MVListedRow(device);
  MVCheck(@"held: a device a client's check could not read says so on its row, and what to do under the pointer", [row.detail isEqual:@"Acme Agent could not read it"] && [row.dotShape isEqual:@"exclamationmark.triangle.fill"] && row.shaped && [row.says hasPrefix:@"Running"] && [row.help hasSuffix:@"Test Acme Agent again in AI Clients"], [NSString stringWithFormat:@"%@ [%@] %@ / %@", row.detail, row.dotShape, row.says, row.help]);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  [@{@"held": @{@"by": @"appdyno mcp", @"client": @"Other Agent"},
     @"need": @"locked",
     @"state": @"stopped",
     @"taken": @YES} enumerateKeysAndObjectsUsingBlock:^(NSString *key, id value, __unused BOOL *stop) {
    NSMutableDictionary *nearer = [device mutableCopy];
    nearer[key] = value;
    NSString *said = MVListedRow(nearer).detail;
    if ([said containsString:@"could not read"]) [wrong addObject:[NSString stringWithFormat:@"%@: %@", key, said]];
  }];
  MVCheck(@"held: and not where it is in use, needs a person, is a person's or is shut down", !wrong.count, [wrong componentsJoinedByString:@" | "]);
}

/// Who holds a device is its row's one line, whole at the window's first size in each language, an agent's server said as an
/// agent. That it runs is its mark's to say, and VoiceOver hears both where they are carried: the line's own text field
/// and the mark, with the system the line has no room for.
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
      NSString *heard = beneath.accessibilityValue, *how = cell.rest.accessibilityLabel, *who = one == plain ? MVFormat(@"In use by %@", @[MVWord(@"an agent")]) : MVFormat(@"Agent: %@", @[MVFormat(@"%@ (default)", @[@"android"])]);
      BOOL runs = cell.rest.accessibilityElement && [how hasPrefix:MVWord(@"Running")] && (one == named || [how hasSuffix:@"iOS 27.2"]);
      BOOL inside = NSContainsRect(NSInsetRect(cell.bounds, -0.5, -0.5), [beneath convertRect:beneath.bounds toView:cell]) && [beneath.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(beneath.frame), 10000)].height <= NSHeight(beneath.frame) + 1;
      BOOL line = NSHeight(cell.frame) <= 40 && [beneath.cell expansionFrameWithFrame:beneath.bounds inView:beneath].size.width <= 0;
      if (!inside || !line || !runs || ![heard isEqual:who]) [wrong addObject:heard ?: @"none"];
      [said addObject:[NSString stringWithFormat:@"%@ “%@” as %@, its mark “%@”, %.0f pt of a row %.0f by %.0f", beneath.accessibilityRole, heard, inside && line ? @"whole" : @"cut", how, NSWidth(beneath.frame), NSWidth(cell.frame), NSHeight(cell.frame)]];
    }
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"held: who holds a device is its row's one line, whole at the window's first size, in English and Turkish, and VoiceOver hears how it stands and who holds it", !wrong.count && said.count == 4, [said componentsJoinedByString:@"; "]);
}

/// A row's words, its mark and that mark's colour, and all of it under the pointer.
static NSString *seen(MVRow *row) {
  NSString *color = same(row.dot, MVMarkAmber()) ? @"amber" : same(row.dot, MVAccent()) ? @"accent"
                                                          : same(row.dot, MVAgent())    ? @"agent"
                                                                                        : @"other";
  return [NSString stringWithFormat:@"%@ [%@ %@] %@", row.detail, row.dotShape, color, [row.help stringByReplacingOccurrencesOfString:@"\n" withString:@" / "]];
}

/// The devices whose row's line does not stand whole at the window's first size: the words that ask for the person end a
/// line, and cut there they would say nothing of it.
static NSArray<NSString *> *cutLines(MVHub *hub, NSArray<NSDictionary *> *devices) {
  [hub.room.window setContentSize:NSMakeSize(1240, 820)];
  [hub.room.window layoutIfNeeded];
  MVPump(0.2);
  MVList *list = [hub valueForKey:@"_list"];
  NSTableView *table = [list valueForKey:@"_table"];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSDictionary *one in devices) {
    NSInteger at = (NSInteger)[list.rows indexOfObject:MVHubRowTitled(hub, MVNamedParts(one[@"name"])[0])];
    NSTextField *line = at < table.numberOfRows ? ((MVRowCell *)[table viewAtColumn:0 row:at makeIfNecessary:YES]).subtitle : nil;
    if (!line.stringValue.length || [line.cell expansionFrameWithFrame:line.bounds inView:line].size.width > 0) [cut addObject:[NSString stringWithFormat:@"%@: “%@” in %.0f pt", one[@"name"], line.stringValue, NSWidth(line.frame)]];
  }
  return cut;
}

/// Who is on a device, in three states, the one a person has to do something about first: an agent needs them, they have
/// it, an agent drives it. And a device handed back from its row, whichever window it was taken over in.
static void checkStates(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSString *in = turkish.boolValue ? @", in Turkish" : @"";
    MVHub *hub = MVOpenHub(NO);
    NSMutableDictionary *drives = [MVHubDevice(@"iPhone 17 Pro (iOS 27.2)", @"simulator", @"running") mutableCopy];
    drives[@"held"] = @{@"by": @"appdyno mcp",
                        @"client": @"Acme Agent"};
    NSMutableDictionary *has = [drives mutableCopy], *needs = [drives mutableCopy], *named = [drives mutableCopy], *alone = [drives mutableCopy];
    has[@"name"] = @"Pixel 9 Pro XL (API 36)";
    has[@"id"] = has[@"serial"] = @"emulator-5554";
    has[@"taken"] = @YES;
    // the person has it too, and what they are asked for comes first
    needs[@"taken"] = @YES;
    needs[@"asks"] = @{@"reason": @"Sign in with the test account",
                       @"client": @"Acme Agent"};
    named[@"held"] = @{@"by": @"appdyno mcp",
                       @"client": @"Acme Agent",
                       @"as": @"ios",
                       @"selected": @YES};
    alone[@"held"] = nil;
    alone[@"taken"] = @YES;
    NSArray<NSString *> *said = @[seen(MVListedRow(drives)), seen(MVListedRow(has)), seen(MVListedRow(needs)), seen(MVListedRow(named)), seen(MVListedRow(alone))];
    NSArray<NSString *> *want = turkish.boolValue ? @[
      @"Acme Agent · iOS 27.2 [sparkles agent] iPhone 17 Pro / Çalışıyor · iOS 27.2 / Acme Agent kullanıyor",
      @"Sizde · Acme Agent bekliyor [person.fill accent] Pixel 9 Pro XL / Çalışıyor · API 36 / Sizde · Acme Agent bekliyor / Acme Agent kullanıyor",
      @"Acme Agent sizi bekliyor [hand.raised.fill amber] iPhone 17 Pro / Çalışıyor · iOS 27.2 / Acme Agent sizi bekliyor / Sign in with the test account / Acme Agent kullanıyor",
      @"Acme Agent: ios (varsayılan) [sparkles agent] iPhone 17 Pro / Çalışıyor · iOS 27.2 / Acme Agent, ios adıyla kullanıyor, varsayılanı bu",
      @"Sizde [person.fill accent] iPhone 17 Pro / Çalışıyor · iOS 27.2 / Sizde",
    ]
                                                  : @[
                                                      @"Acme Agent · iOS 27.2 [sparkles agent] iPhone 17 Pro / Running · iOS 27.2 / In use by Acme Agent",
                                                      @"You have it · Acme Agent waits [person.fill accent] Pixel 9 Pro XL / Running · API 36 / You have it · Acme Agent waits / In use by Acme Agent",
                                                      @"Acme Agent needs you [hand.raised.fill amber] iPhone 17 Pro / Running · iOS 27.2 / Acme Agent needs you / Sign in with the test account / In use by Acme Agent",
                                                      @"Acme Agent: ios (default) [sparkles agent] iPhone 17 Pro / Running · iOS 27.2 / In use by Acme Agent as ios, its default",
                                                      @"You have it [person.fill accent] iPhone 17 Pro / Running · iOS 27.2 / You have it",
                                                    ];
    MVCheck([@"held: a row says who needs the person, else that they have it, else whose agent drives it" stringByAppendingString:in], [said isEqual:want], [said componentsJoinedByString:@"\n"]);
    needs[@"name"] = @"iPhone Air (iOS 27.2)";
    needs[@"id"] = needs[@"serial"] = @"asking";
    named[@"name"] = @"iPhone 16e (iOS 26.0)";
    named[@"id"] = named[@"serial"] = @"named";
    [hub show:@{@"devices": @[drives, has, needs, named],
                @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
    NSArray<NSString *> *cut = cutLines(hub, @[drives, has, needs, named]);
    MVCheck([@"held: each of them stands whole on its row's one line at the window's first size" stringByAppendingString:in], !cut.count, [cut componentsJoinedByString:@"; "]);
    NSMenu *menu = ((MVList *)[hub valueForKey:@"_list"]).rowMenu;
    NSMenuItem *back = [menu itemAtIndex:[menu indexOfItemWithTarget:hub andAction:NSSelectorFromString(@"handBackClicked:")]];
    [hub setValue:drives[@"id"] forKey:@"_menuKey"];
    BOOL free = [hub validateMenuItem:back];
    [hub setValue:has[@"id"] forKey:@"_menuKey"];
    BOOL taken = [hub validateMenuItem:back];
    MVHubKeepSaid();
    [NSApp sendAction:back.action to:back.target from:back];
    NSDictionary *asked = MVHubAsked(@"handBack").lastObject;
    MVTapEmits(nil);
    MVCheck([@"held: a device the person has is handed back from its row's menu, and one they have not is not" stringByAppendingString:in], !free && taken && [back.title isEqual:MVWord(@"Hand Back")] && [asked[@"serial"] isEqual:@"emulator-5554"], asked.description);
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
}

void MVCheckHubHeld(void) {
  checkHeld();
  checkStates();
  checkUnread();
  checkHeldWhole();
}
