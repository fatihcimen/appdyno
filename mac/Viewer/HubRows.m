// The sidebar's devices: what each is called and how it stands, in one name everywhere.
#import "HubParts.h"
#import "List.h"
#import "Window.h"
#import "Words.h"

NSString *const MVFoldKey = @"fold:";
NSString *const MVKindKey = @"kind:";
NSString *const MVPhoneKey = @"kind:phone";
NSString *const MVPlaceKey = @"place:";
NSString *const MVSearchKey = @"search:";

NSString *MVDeviceSymbol(NSDictionary *device) {
  if ([device[@"model"] hasPrefix:@"iPad"]) return @"ipad";
  if ([device[@"model"] hasPrefix:@"Apple Watch"]) return @"applewatch";
  return [device[@"platform"] isEqual:@"android"] ? @"smartphone" : @"iphone";
}

static BOOL matches(NSDictionary *device, NSString *words) {
  return MVHoldsWords([NSString stringWithFormat:@"%@ %@ %@", device[@"name"] ?: @"", device[@"model"] ?: @"", device[@"detail"] ?: @""], words);
}

/// A simulator's or an emulator's name, and the system it holds, which it carries in brackets.
NSArray<NSString *> *MVNamedParts(NSString *name) {
  NSRange open = [name rangeOfString:@" (" options:NSBackwardsSearch];
  if (open.location == NSNotFound || ![name hasSuffix:@")"]) return @[name, @""];
  NSString *inside = [name substringWithRange:NSMakeRange(NSMaxRange(open), name.length - NSMaxRange(open) - 1)];
  // an emulator's says the API level it was made with
  BOOL system = [inside hasPrefix:@"iOS"] || [inside hasPrefix:@"Android"] || [inside hasPrefix:@"API"];
  return system ? @[[name substringToIndex:open.location], inside] : @[name, @""];
}

static NSDictionary *_Nullable heldOf(NSDictionary *device) {
  return [device[@"held"] isKindOfClass:NSDictionary.class] ? device[@"held"] : nil;
}

/// An agent holds it: by the name its client gave it, as its default, or by its server's command, which no person typed.
static BOOL agentHolds(NSDictionary *device) {
  NSDictionary *held = heldOf(device);
  return [held[@"as"] isKindOfClass:NSString.class] || [held[@"selected"] boolValue] || [held[@"by"] isEqual:@"appdyno mcp"];
}

/// A device's client where it is known, as the hub says it.
static NSString *_Nullable clientOf(NSDictionary *_Nullable said) {
  return [said[@"client"] isKindOfClass:NSString.class] ? said[@"client"] : nil;
}

/// Who holds it beside the hub: an agent by its client's name, with the name that client gave the device, and its default
/// where it holds more. In few words on its row, where the whole of them wrapped to three lines, and `whole` under the
/// pointer.
static NSString *_Nullable heldWords(NSDictionary *device, BOOL whole) {
  NSDictionary *held = heldOf(device);
  if (!held) return nil;
  if (!agentHolds(device)) return MVFormat(@"In use by %@", @[[held[@"by"] isKindOfClass:NSString.class] ? held[@"by"] : @""]);
  NSString *client = clientOf(held), *as = [held[@"as"] isKindOfClass:NSString.class] ? held[@"as"] : nil;
  BOOL selected = [held[@"selected"] boolValue];
  if (whole || !(client || as)) {
    NSString *who = client ?: MVWord(@"an agent");
    if (as) return MVFormat(selected ? @"In use by %@ as %@, its default" : @"In use by %@ as %@", @[who, as]);
    return MVFormat(selected ? @"In use by %@, its default" : @"In use by %@", @[who]);
  }
  if (!as) return client;
  NSString *called = selected ? MVFormat(@"%@ (default)", @[as]) : as;
  return client ? [NSString stringWithFormat:@"%@: %@", client, called] : MVFormat(@"Agent: %@", @[called]);
}

/// What an agent asks of a person on the device, and none where none does.
static NSDictionary *_Nullable asksOf(NSDictionary *device) {
  return [device[@"asks"] isKindOfClass:NSDictionary.class] ? device[@"asks"] : nil;
}

BOOL MVDeviceTaken(NSDictionary *device) {
  return [device[@"taken"] isEqual:@YES];
}

/// What the person has to do with the device now, before all else its row says: an agent needs them there, or they have it
/// and an agent waits for them to give it back.
static NSString *_Nullable personWords(NSDictionary *device) {
  NSDictionary *asks = asksOf(device);
  NSString *client = clientOf(asks) ?: clientOf(heldOf(device));
  if (asks) return MVNeedsYou(client);
  if (!MVDeviceTaken(device)) return nil;
  NSString *yours = MVWord(@"You have it");
  return client ? [NSString stringWithFormat:@"%@ · %@", yours, MVFormat(@"%@ waits", @[client])] : yours;
}

/// The client whose check could not read a device that runs, where nothing nearer stands in the way: the device's own need,
/// a person who has it, or who else does.
static NSString *_Nullable unreadBy(NSDictionary *device) {
  BOOL up = [device[@"state"] isEqual:@"running"] && !device[@"need"] && !asksOf(device) && !MVDeviceTaken(device) && !heldOf(device);
  return up && [device[@"unread"] isKindOfClass:NSString.class] ? device[@"unread"] : nil;
}

/// One that runs is green, and in the agent's colour while an agent holds it, as over the picture it drives.
static NSColor *_Nullable stateColor(NSDictionary *device) {
  BOOL up = [device[@"state"] isEqual:@"running"], mirrored = [device[@"mirrored"] boolValue];
  if ((up || mirrored) && agentHolds(device)) return MVAgent();
  if (mirrored) return MVAccent();
  return up ? MVGreen() : nil;
}

/// How a device stands, in words, first on its line in the sidebar: a dot's colour alone said nothing to VoiceOver, nor to
/// a person who tells no green from grey. A phone listed is joined, and says only a need or its own window.
static NSString *_Nullable stateWords(NSDictionary *device) {
  if (device[@"need"]) return MVSentence(device[@"needSaid"] ?: @"Needs you");
  if ([device[@"recorded"] boolValue]) return MVWord(@"Recording");
  if ([device[@"mirrored"] boolValue]) return MVWord(@"In a window of its own");
  if ([device[@"kind"] isEqual:@"phone"]) return nil;
  return MVWord([device[@"state"] isEqual:@"running"] ? @"Running" : @"Shut down");
}

/// What a row says of a device beneath its name `own`: its system, its model, what else it said and how it is driven.
static NSMutableArray<NSString *> *aboutOf(NSDictionary *device, NSString *own) {
  NSString *model = device[@"model"], *system = MVNamedParts(device[@"name"] ?: @"")[1];
  NSMutableArray<NSString *> *about = [NSMutableArray array];
  if (system.length) [about addObject:system];
  if (model.length && ![model isEqual:own]) [about addObject:model];
  if ([device[@"detail"] length] && ![device[@"detail"] isEqual:model]) [about addObject:device[@"detail"]];
  NSString *drive = @{@"bare": @"Driven with nothing installed", @"runner": @"Driven by Appdyno's helper app"}[device[@"drive"] ?: @""];
  if (drive) [about addObject:MVWord(drive)];
  return about;
}

/// Its mark: what the device itself needs of a person first, then who is on it, by the shapes and colours of the strip
/// under the device.
static void markRow(MVRow *row, NSDictionary *device) {
  BOOL needs = device[@"need"] != nil, asks = asksOf(device) != nil, taken = MVDeviceTaken(device), held = agentHolds(device), unread = unreadBy(device) != nil;
  row.dot = needs || asks || unread ? MVMarkAmber() : taken ? MVAccent()
                                                            : stateColor(device);
  row.dotShape = needs || unread ? @"exclamationmark.triangle.fill" : asks                          ? MVToneSymbol(MVToneYou)
                                                                  : taken                           ? MVToneSymbol(MVToneYours)
                                                                  : held                            ? @"sparkles"
                                                                  : [device[@"recorded"] boolValue] ? @"record.circle"
                                                                  : [device[@"mirrored"] boolValue] ? @"macwindow"
                                                                                                    : @"play.circle.fill";
  row.shaped = needs || asks || taken || held || unread;
}

MVRow *MVDeviceRow(NSDictionary *device) {
  MVRow *row = [MVRow new];
  // one name everywhere: what it was named, then its system and its model. A simulator went by its model, so two iPhone
  // 17 Pro read alike and the name typed in New Simulator seemed lost
  row.title = MVNamedParts(device[@"name"] ?: @"")[0];
  NSArray<NSString *> *about = aboutOf(device, row.title);
  NSString * (^said)(BOOL) = ^(BOOL whole) {
    NSString *held = heldWords(device, whole);
    return [held ? [@[held] arrayByAddingObjectsFromArray:about] : about componentsJoinedByString:@" · "];
  };
  row.detail = said(NO);
  // whole where its Start leaves the line too little room
  row.help = row.detail.length ? [NSString stringWithFormat:@"%@\n%@", row.title, said(YES)] : row.title;
  row.symbol = MVDeviceSymbol(device);
  // in the accent while it runs, as a place's is, and quiet while there is nothing of it to see
  BOOL needs = device[@"need"] != nil;
  row.tint = [device[@"state"] isEqual:@"running"] && !needs ? MVAccent() : MVQuietColor();
  markRow(row, device);
  row.key = device[@"id"];
  return row;
}

MVRow *MVListedRow(NSDictionary *device) {
  MVRow *row = MVDeviceRow(device);
  NSString *state = stateWords(device), *person = personWords(device), *held = heldWords(device, NO), *link = device[@"link"];
  NSMutableArray<NSString *> *line = aboutOf(device, row.title);
  if (state) [line insertObject:state atIndex:0];
  // a phone on a cable says so where it has nothing else to say: one by the network always does
  else if (!line.count && link.length) [line addObject:link];
  row.detail = [line componentsJoinedByString:@" · "];
  // whole under the pointer: how it stands, who is on it, and what an agent asks for there
  NSMutableArray<NSString *> *whole = [NSMutableArray arrayWithObjects:row.title, row.detail, nil];
  if (person) [whole addObject:person];
  NSString *reason = asksOf(device)[@"reason"];
  if ([reason isKindOfClass:NSString.class]) [whole addObject:MVSentence(reason)];
  if (held) [whole addObject:heldWords(device, YES)];
  row.help = [whole componentsJoinedByString:@"\n"];
  NSString *unread = unreadBy(device);
  if (unread) {
    [whole addObject:MVFormat(@"Test %@ again in AI Clients", @[unread])];
    row.help = [whole componentsJoinedByString:@"\n"];
    row.says = row.detail;
    row.detail = MVFormat(@"%@ could not read it", @[unread]);
    return row;
  }
  // one line has no room for how it stands and who holds it: held, it runs, which its mark says, to VoiceOver too
  if (!person && (!held || !row.dot)) return row;
  row.says = row.detail;
  // its system beside an agent's client, which two of a model are told apart by, but for one with a name of the client's
  // own, whose end the system cut off; what is asked of the person stands alone
  NSDictionary *holds = person ? nil : heldOf(device);
  if (clientOf(holds) && !holds[@"as"]) [line removeObject:state ?: @""];
  else line = [NSMutableArray array];
  row.detail = person ?: [[@[held] arrayByAddingObjectsFromArray:line] componentsJoinedByString:@" · "];
  return row;
}

/// One phone whatever the way to it: a row by the network carries its serial on the cable.
static NSString *phoneOf(NSDictionary *device) {
  return device[@"sameAs"] ?: device[@"serial"] ?
                                                : device[@"id"];
}

/// A phone that left one way in and runs by another needs nothing of a person.
static BOOL hereAnotherWay(NSDictionary *gone, NSArray<NSDictionary *> *devices) {
  for (NSDictionary *device in devices)
    if ([phoneOf(device) isEqual:phoneOf(gone)]) return YES;
  return NO;
}

/// A phone that left: dimmed and said in words, for as long as it stays the one chosen.
static MVRow *goneRow(NSDictionary *device) {
  MVRow *row = MVDeviceRow(device);
  row.detail = MVWord(@"Disconnected");
  row.dot = nil;
  row.symbol = @"cable.connector.slash";
  row.tint = MVMarkAmber();
  return row;
}

@implementation MVHub (Rows)

/// A kind's section past this many folds at its header, and stays as a person left it.
static const NSUInteger kFoldPast = 8;

static NSString *kindTitle(NSString *kind) {
  return [kind isEqual:@"emulator"] ? @"Emulators" : @"Simulators";
}

/// A line of a section that is no device: why it has none, that its tool is still asked, or that there is none yet.
static MVRow *sayRow(NSString *kind, NSString *title, NSString *detail, NSString *symbol) {
  MVRow *row = [MVRow new];
  row.title = title;
  row.detail = detail;
  row.symbol = symbol;
  row.tint = MVQuietColor();
  row.wraps = detail.length > 0;
  row.low = !row.wraps;
  row.key = [MVKindKey stringByAppendingString:kind];
  return row;
}

/// That a kind has none yet, with what gets one.
static MVRow *noneRow(NSString *kind) {
  NSDictionary<NSString *, NSArray<NSString *> *> *words = @{
    @"phone": @[@"No phone yet", @"cable.connector", @"Connect…"],
    @"simulator": @[@"No simulator yet", @"iphone", @"New…"],
    @"emulator": @[@"No emulator yet", @"smartphone", @"New…"],
  };
  MVRow *row = sayRow(kind, MVWord(words[kind][0]), @"", words[kind][1]);
  row.button = words[kind][2];
  return row;
}

/// Each kind this Mac can start has its section, empty or not: what runs first, then what is shut down, each with Start.
/// A list that folded what was shut down read as a Mac with no simulator.
- (void)listKind:(NSString *)kind about:(NSDictionary *)about into:(NSMutableArray<MVRow *> *)rows words:(NSString *)words {
  NSMutableArray<MVRow *> *running = [NSMutableArray array], *off = [NSMutableArray array];
  for (NSDictionary *device in _devices) {
    if (![device[@"kind"] isEqual:kind] || device[@"need"] || !matches(device, words)) continue;
    MVRow *row = MVListedRow(device);
    BOOL up = [device[@"state"] isEqual:@"running"];
    if (!up && [_starting isEqual:device[@"id"]]) {
      row.detail = MVWord(@"Starting…");
      row.waitsSince = _startingSince;
    } else if (!up) {
      row.button = @"Start";
      // a Start on every row cut iPhone 18 Pro Max to iPhone 18 Pro…, which read as the row above
      row.buttonWhenPointed = YES;
    }
    [up ? running : off addObject:row];
  }
  NSUInteger count = running.count + off.count;
  // what is being made first, under the heading, folded or not: a kind with one under way has one coming
  NSArray<MVRow *> *making = [self makingRowsOf:kind words:words];
  BOOL empty = !count && !making.count;
  NSDictionary *problem = [about[@"problem"] isKindOfClass:NSDictionary.class] ? about[@"problem"] : nil;
  // a heading over nothing says a search found something there; and with no device at all the page beside the list says so,
  // with the ways to a first one, which stood here a second time
  if ((words.length || !_devices.count) && empty && !problem && ![about[@"waiting"] boolValue]) return;
  BOOL foldable = count > kFoldPast && !words.length, folded = foldable && [_folds containsObject:kind];
  MVRow *header = [MVRow headerNamed:MVWord(kindTitle(kind))];
  if (foldable) {
    header.key = [MVFoldKey stringByAppendingString:kind];
    header.count = count;
    header.closed = folded;
  }
  // the same heading as a search sets its fold aside, so its first letter draws it anew in place: one heading faded out and
  // another in, each a row made and laid out, were half that letter's pass
  header.identity = [@"kind heading:" stringByAppendingString:kind];
  [rows addObject:header];
  [rows addObjectsFromArray:making];
  if (problem) {
    // its head on the line, as a line is cut where the sidebar ends; the rest and what to do wrap beneath
    NSString *said = MVSentence(problem[@"said"] ?: @""), *fix = MVCapitalized(MVSentence(problem[@"fix"] ?: @""));
    NSRange colon = [said rangeOfString:@": "];
    NSString *head = colon.location == NSNotFound ? said : [said substringToIndex:colon.location];
    NSString *rest = colon.location == NSNotFound ? @"" : [MVCapitalized([said substringFromIndex:NSMaxRange(colon)]) stringByAppendingString:@". "];
    MVRow *why = sayRow(kind, head, [rest stringByAppendingString:fix], @"exclamationmark.triangle");
    why.help = [NSString stringWithFormat:@"%@\n%@", said, fix];
    [rows addObject:why];
  } else if (empty && [about[@"waiting"] boolValue]) [rows addObject:sayRow(kind, MVWord(@"Asking for them…"), MVWord(@"The first answer after a Mac starts can take a minute."), @"hourglass")];
  else if (empty && !words.length) [rows addObject:noneRow(kind)];
  [rows addObjectsFromArray:running];
  if (!folded) [rows addObjectsFromArray:off];
}

/// A line about the search itself, under what it found.
static MVRow *searchRow(NSString *title, NSString *detail, NSString *symbol) {
  MVRow *row = sayRow(@"", MVWord(title), detail, symbol);
  row.key = [MVSearchKey stringByAppendingString:title];
  return row;
}

/// What a search leaves unsaid by its rows alone: that nothing fits, with the way back, and which device is on screen where
/// the search leaves that one out, as it changes what is listed and never what is shown.
- (void)listSearch:(NSString *)words into:(NSMutableArray<MVRow *> *)rows {
  if (![words stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet].length) return;
  BOOL none = YES;
  for (MVRow *row in rows)
    if (!row.header && ![row.key hasPrefix:MVKindKey] && ![row.key isEqual:_left[@"id"]]) none = NO;
  if (none) {
    MVRow *row = searchRow(@"No matches", @"", @"magnifyingglass");
    row.button = @"Clear";
    [rows addObject:row];
  }
  // a row of its own: beside the button its words had no room
  if (_shown && !_placeShown && !matches(_shown, words)) [rows addObject:searchRow(@"On Screen", MVFormat(@"%@, left out by the search", @[MVDeviceRow(_shown).title]), MVDeviceSymbol(_shown))];
}

/// The kinds the hub said it has, simulators first; a list that named none has those its devices are of, and those being
/// made, whose rows stand at once.
- (NSArray<NSDictionary *> *)kindsListed {
  NSMutableArray<NSDictionary *> *kinds = [NSMutableArray array];
  for (NSString *kind in @[@"simulator", @"emulator"]) {
    NSDictionary *said = nil;
    for (NSDictionary *one in _kinds)
      if ([one isKindOfClass:NSDictionary.class] && [one[@"kind"] isEqual:kind]) said = one;
    if (said || [[_devices valueForKey:@"kind"] containsObject:kind] || [[_makings.allValues valueForKey:@"kind"] containsObject:kind]) [kinds addObject:said ?: @{@"kind": kind}];
  }
  return kinds;
}

/// AppKit makes its spell checker at the first letter typed into any field, a third of that letter's pass: it is made in
/// the pass after the search takes the keyboard, before a person can type.
- (nullable id)windowWillReturnFieldEditor:(NSWindow *)sender toObject:(nullable id)client {
  if (client == _search) MVInPasses(@[^{
    [NSSpellChecker sharedSpellChecker];
  }]);
  return nil;
}

/// A letter shows in its field first, and the list goes by it in the pass after: both in one held that letter's frame
/// twice as long.
- (void)controlTextDidChange:(NSNotification *)notification {
  if (_searchDue) return;
  _searchDue = YES;
  __weak MVHub *weak = self;
  MVInPasses(@[^{
    [weak listSearched];
  }]);
}

/// What needs a person first, then phones, and a section for each kind of virtual device.
- (void)listDevices {
  _searchDue = NO;
  NSString *words = _search.stringValue;
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  NSMutableArray<MVRow *> *phones = [NSMutableArray array], *needs = [NSMutableArray array];
  for (NSDictionary *device in _devices) {
    if (!matches(device, words)) continue;
    if (device[@"need"]) [needs addObject:MVListedRow(device)];
    else if ([device[@"kind"] isEqual:@"phone"]) [phones addObject:MVListedRow(device)];
  }
  if (_left && !hereAnotherWay(_left, _devices)) [needs insertObject:goneRow(_left) atIndex:0];
  if (needs.count) [rows addObject:[MVRow headerNamed:MVWord(@"Needs You")]];
  [rows addObjectsFromArray:needs];
  // once a device is listed, as with none the page beside the list says how one comes: one that waits for a person above
  // is no phone missing here, nor is one a search leaves out; as every row moves up with it, it goes a pass after the
  // letter that begins the search
  if (!phones.count && !needs.count && _devices.count && !(words.length && _searches)) {
    [phones addObject:noneRow(@"phone")];
    if (words.length) MVInPasses(@[^{
      [self listDevices];
    }]);
  }
  _searches = words.length > 0;
  if (phones.count) [rows addObject:[MVRow headerNamed:MVWord(@"Phones")]];
  [rows addObjectsFromArray:phones];
  for (NSDictionary *kind in [self kindsListed]) [self listKind:kind[@"kind"] about:kind into:rows words:words];
  [self listSearch:words into:rows];
  _list.rows = rows;
  [self markChosen];
  [self sayDevices];
}

- (BOOL)sidebarClosed {
  return _sidebarItem.collapsed;
}

- (void)listSearched {
  if (_searchDue) [self listDevices];
}

- (NSArray<NSString *> *)rowTitles {
  [self listSearched];
  return [[_list.rows valueForKey:@"title"] arrayByAddingObjectsFromArray:[_placeList.rows valueForKey:@"title"] ?: @[]];
}

/// What the sidebar says of a device, for the bar over it.
- (nullable NSDictionary *)rowFor:(NSString *)serial {
  for (NSDictionary *device in _devices) {
    if (![(device[@"serial"] ?: device[@"id"]) isEqual:serial]) continue;
    MVRow *row = MVDeviceRow(device);
    return @{@"title": row.title ?: @"", @"about": row.detail ?: @"", @"link": device[@"link"] ?: @""};
  }
  return nil;
}

/// Who came and who left, for a person who cannot see the list change: a phone by its cable, and what this Mac runs as it
/// starts and shuts down. The first list says nothing: nothing moved.
- (void)sayWhatMoved {
  NSMutableDictionary<NSString *, NSDictionary *> *now = [NSMutableDictionary dictionary];
  for (NSDictionary *device in _devices)
    if ([device[@"state"] isEqual:@"running"]) now[device[@"id"]] = device;
  void (^say)(NSDictionary *, NSString *, NSString *) = ^(NSDictionary *device, NSString *phone, NSString *virtual) {
    MVAnnounce(MVFormat([device[@"kind"] isEqual:@"phone"] ? phone : virtual, @[MVNamedParts(device[@"name"] ?: @"")[0]]));
  };
  NSDictionary<NSString *, NSDictionary *> *seen = _seen;
  _seen = now;
  if (!seen) return;
  for (NSString *id in now)
    if (!seen[id]) say(now[id], @"%@ connected", @"%@ started");
  for (NSString *id in seen)
    if (!now[id]) say(seen[id], @"%@ unplugged", @"%@ shut down");
}

@end
