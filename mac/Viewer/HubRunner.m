// Connect a Phone's part for an iPhone driven by its screen: appdyno's helper app, built and signed with a team of Xcode's.
// Each team is said as Xcode says it, by its name and id; the one in use is said with a tick. A build counts its steps
// as `appdyno ios build` takes them, each said when it is done: building for the simulators, then for iPhones, then the
// older builds removed, then one signing for each iPhone on a cable. Each takes from a second to minutes, so a step's
// bar moves by steps, and the time it has taken is said beside it.
#import "HubPage.h"
#import "Label.h"
#import "Place.h"
#import "Wait.h"
#import "Words.h"

static const double kWaitWide = 360;

/// What a build says as each of its steps ends, in the order it takes them.
static NSArray<NSString *> *buildSteps(void) {
  return @[@"Building for simulators", @"Building for iPhones", @"Removing older builds", @"Signing for your iPhone"];
}

/// How many steps a build has said are done, from what it printed: each line it ends a step with.
static NSUInteger stepsDone(NSString *said) {
  NSRegularExpression *ended = [NSRegularExpression regularExpressionWithPattern:@"^(?:simulator: |device: |older builds removed: |iPhone [^:\\n]+: )" options:NSRegularExpressionAnchorsMatchLines error:nil];
  return [ended numberOfMatchesInString:said options:0 range:NSMakeRange(0, said.length)];
}

@implementation MVRunnerCard {
  NSTextField *_lines, *_says, *_noTeam, *_using;
  MVAccentButton *_build;
  NSPopUpButton *_teams;
  /// The team the last look found in use.
  NSString *_inUse;
  NSView *_teamRow, *_usingRow;
  MVWaitView *_wait;
  NSDictionary *_guide;
  NSMutableString *_said;
  NSDate *_since;
}

- (instancetype)init {
  if ((self = [super init])) {
    _lines = MVParagraph(@"", MVStyleNote);
    // what the helper app's checks found, as a tool says it
    MVHoldContent(_lines);
    _build = MVPlacePrimary(@"Build Helper App", @"run:runner", self, @selector(build:));
    _says = MVParagraph(@"To drive an iPhone by its screen, Appdyno puts a small helper app on it. That takes Xcode and a signing team.", MVStyleBody);
    // where Xcode holds more than one team, the person chooses: none is guessed
    _teams = [NSPopUpButton new];
    _teams.identifier = @"teams";
    _teams.accessibilityLabel = MVWord(@"Signing Team");
    _teamRow = MVFormBox(@[MVFormRow(@"Signing Team", @[_teams, MVPlaceButton(@"Use This Team", @"run:team", self, @selector(useTeam:))])]);
    _noTeam = MVParagraph(@"Add an Apple ID in Xcode, Settings, Accounts. A free one will do.", MVStyleNote);
    // a team's name is a person's or their company's, said as Xcode says it
    _using = MVText(@"", MVStyleSub);
    MVHoldContent(_using);
    NSImageView *tick = [NSImageView imageViewWithImage:[NSImage imageWithSystemSymbolName:@"checkmark.circle.fill" accessibilityDescription:nil]];
    tick.contentTintColor = NSColor.systemGreenColor;
    MVUnheard(tick);
    _usingRow = [NSStackView stackViewWithViews:@[tick, _using]];
    ((NSStackView *)_usingRow).spacing = 4;
    _wait = MVNewWait(MVStyleNote, kWaitWide);
    _wait.identifier = @"runnerWait";
    [_wait stopWith:@"Stop" name:@"runnerStop" target:self action:@selector(stop:)];
    _wait.hidden = YES;
    _view = MVPageSection(@"Appdyno's Helper App", @[_says, _teamRow, _usingRow, _noTeam, _wait, _lines, MVPageButtons(@[_build])]);
  }
  return self;
}

- (void)setQuiet:(BOOL)quiet {
  _build.quiet = quiet;
}

- (BOOL)quiet {
  return _build.quiet;
}

- (void)show:(NSDictionary *)guide {
  _guide = guide;
  _view.hidden = _waits || ![guide[@"maker"] isEqual:@"apple"];
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (NSDictionary *check in guide[@"runner"]) [lines addObject:[NSString stringWithFormat:@"%@: %@", check[@"name"], check[@"detail"]]];
  _lines.stringValue = [lines componentsJoinedByString:@"\n"];
  _lines.hidden = lines.count == 0 || _said != nil;
  // a phone driven with nothing installed needs the helper app only to be measured
  _says.stringValue = MVWord([guide[@"drive"] isEqual:@"bare"] ? @"For measuring. This iPhone is driven with nothing installed: reads and touches work. Measuring needs Appdyno's helper app, signed with your team." : @"To drive an iPhone by its screen, Appdyno puts a small helper app on it. That takes Xcode and a signing team.");
  NSArray *teams = [guide[@"teams"] isKindOfClass:NSArray.class] ? guide[@"teams"] : nil;
  _noTeam.hidden = !teams || teams.count > 0;
  _teamRow.hidden = teams.count < 2;
  [self showTeams:teams kept:guide[@"team"]];
}

/// A team as Xcode says it: its name, then its id; its id alone where Xcode holds no name.
static NSString *teamSaid(NSDictionary *team) {
  NSString *name = [team[@"name"] isKindOfClass:NSString.class] ? team[@"name"] : nil;
  return name.length ? [NSString stringWithFormat:@"%@ (%@)", name, team[@"id"]] : team[@"id"];
}

/// Xcode's teams by their names, each holding its id; the one in use chosen and said, which with one team is that one.
- (void)showTeams:(NSArray<NSDictionary *> *)teams kept:(id)kept {
  NSArray<NSString *> *ids = [teams valueForKey:@"id"] ?: @[];
  BOOL others = ![[_teams.itemArray valueForKey:@"representedObject"] isEqual:ids];
  if (others) {
    [_teams removeAllItems];
    for (NSDictionary *team in teams) {
      [_teams addItemWithTitle:teamSaid(team)];
      _teams.lastItem.representedObject = team[@"id"];
    }
  }
  NSDictionary *used = teams.count == 1 ? teams[0] : nil;
  for (NSDictionary *team in teams)
    if ([kept isKindOfClass:NSString.class] && [team[@"id"] isEqual:kept]) used = team;
  // the place is looked at again every few seconds: one a person has just picked stays, for Use This Team to send
  if (used && (others || ![used[@"id"] isEqual:_inUse])) [_teams selectItemAtIndex:[_teams indexOfItemWithRepresentedObject:used[@"id"]]];
  _inUse = used[@"id"];
  NSString *name = [used[@"name"] isKindOfClass:NSString.class] && [used[@"name"] length] ? used[@"name"] : used[@"id"];
  _usingRow.hidden = !used;
  if (used) _using.stringValue = MVFormat(@"Using %@", @[name]);
}

- (void)useTeam:(id)sender {
  NSString *team = _teams.selectedItem.representedObject;
  if (team) MVAskClients(@"run", @{@"name": @"team", @"team": team});
}

- (void)build:(id)sender {
  MVAskClients(@"run", @{@"name": @"runner"});
}

- (void)stop:(id)sender {
  MVAskClients(@"run", @{@"name": @"runner", @"stop": @YES});
}

/// A build as it goes: which step it is at, of how many, and how long it has taken; its end says what came of it below.
- (void)heard:(NSDictionary *)run {
  if (![run[@"name"] isEqual:@"runner"]) return;
  if (run[@"started"]) {
    _said = [NSMutableString string];
    _since = [NSDate date];
  }
  if ([run[@"text"] isKindOfClass:NSString.class]) [_said appendString:run[@"text"]];
  if (run[@"code"]) _said = nil;
  [self drawBuild];
}

- (void)drawBuild {
  BOOL building = _said != nil;
  _wait.hidden = !building;
  _build.enabled = !building;
  _lines.hidden = building || !_lines.stringValue.length;
  if (!building) return;
  // the build signs for each iPhone on a cable; the one this place stands for is one
  NSUInteger all = buildSteps().count - ([_guide[@"serial"] length] ? 0 : 1), done = MIN(stepsDone(_said), all - 1);
  _wait.words = MVFormat(@"%@, step %@ of %@", @[MVWord(buildSteps()[done]), @(done + 1).stringValue, @(all).stringValue]);
  _wait.part = (double)done / all;
  _wait.since = _since;
}

@end
