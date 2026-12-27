// Tools with no parent: every control is pressed by a real click through the window's hit testing, and what a click
// asks of the parent is heard here. A device run has the parent.
#import "Place.h"
#import "RunPage.h"
#import "SelfTest.h"
#import "Wait.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gAsked;

/// A real click, and the one word it asked of the parent.
static NSDictionary *clicked(MVHub *hub, NSString *name) {
  [gAsked removeAllObjects];
  [hub pokeClick:name];
  MVPump(0.1);
  return gAsked.lastObject;
}

static NSString *wordsOf(MVHub *hub) {
  return [[MVHubParts(hub) valueForKey:@"text"] componentsJoinedByString:@"|"];
}

static BOOL says(MVHub *hub, NSString *english) {
  return [wordsOf(hub) containsString:MVWord(english)];
}

/// Whatever goes on turning under a view.
static BOOL turning(NSView *view) {
  if ([view isKindOfClass:NSProgressIndicator.class] && !view.hiddenOrHasHiddenAncestor) return YES;
  for (NSView *sub in view.subviews)
    if (turning(sub)) return YES;
  return NO;
}

/// The wait that shows under a view.
static MVWaitView *_Nullable waitShown(NSView *view) {
  if ([view isKindOfClass:MVWaitView.class] && !view.hiddenOrHasHiddenAncestor) return (MVWaitView *)view;
  for (NSView *sub in view.subviews) {
    MVWaitView *found = waitShown(sub);
    if (found) return found;
  }
  return nil;
}

/// A run under way said Running… beside a spinner and no time, however long it ran: it stands as every wait does, its
/// Stop the row's own button, which the hub takes to stop it.
static void checkRunWait(MVHub *hub, NSString *name) {
  MVWaitView *wait = waitShown(hub.room.window.contentView);
  NSProgressIndicator *spinner = wait.indicator;
  MVCheck(@"tools: a run under way shows a spinner beside Running…, in its result's place", spinner.style == NSProgressIndicatorStyleSpinning && !spinner.hiddenOrHasHiddenAncestor && [wait.words isEqual:MVWord(@"Running…")], wait.words);
  wait.since = [NSDate dateWithTimeIntervalSinceNow:-12];
  NSButton *stop = MVFindControl(hub.room.window.contentView, [@"run:" stringByAppendingString:name]);
  MVCheck(@"tools: past 3 s it says how long it has run, its Stop the row's own button", [wait.elapsed isEqual:MVFormat(@"%@ s", @[@"12"])] && wait.ticking && !wait.stop && [stop.title isEqual:MVWord(@"Stop")], wait.elapsed);
}

/// The label that says these words, under a view.
static NSView *labelSaying(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && !((NSTextField *)view).editable && [((NSTextField *)view).stringValue isEqual:words]) return view;
  for (NSView *sub in view.subviews) {
    NSView *found = labelSaying(sub, words);
    if (found) return found;
  }
  return nil;
}

@interface MVToolsPane (Picked)
- (void)appPicked:(NSMenuItem *)item;
@end

void MVCheckTools(MVHub *hub) {
  gAsked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    NSString *what = message[@"do"];
    if (![what isEqual:@"list"] && ![what isEqual:@"apps"] && ![what isEqual:@"pool"] && !([what isEqual:@"connect"] && ![message[@"fresh"] boolValue])) [gAsked addObject:message];
  });
  MVToolsPane *tools = hub.toolsPane;
  // where macOS posts no click, Tools is chosen for what is read of it after
  if (!MVPokeRow(hub, @"Tools")) MVChooseHubRowForSetUp(hub, @"Tools");
  MVPump(0.2);
  MVCheckRowClick(@"tools: a real click on its row takes the room", hub.placeShown == tools, nil);
  [tools chooseApp:@"" folder:@""];
  [tools fillDevice:nil];
  // a pool not read yet is a wait of its own, which SelfTestPool looks at
  [tools showPool:@{@"devices": @[],
                    @"bases": @[]}];
  NSView *top = hub.room.window.contentView;
  [top layoutSubtreeIfNeeded];
  NSView *appName = labelSaying(top, MVWord(@"App")), *appList = MVFindControl(top, @"appList");
  double nameMid = NSMidY([appName convertRect:appName.bounds toView:nil]), listMid = NSMidY([appList convertRect:appList.bounds toView:nil]);
  MVCheck(@"tools: App stands on the line of its field", appName && appList && fabs(nameMid - listMid) < 1.5, [NSString stringWithFormat:@"%.1f, %.1f", nameMid, listMid]);
  NSView *app = [tools valueForKey:@"_app"], *folder = [tools valueForKey:@"_folder"];
  MVCheck(@"tools: the app's and the folder's fields are heard by their names, filled or not", [app.accessibilityLabel isEqual:MVWord(@"App")] && [folder.accessibilityLabel isEqual:MVWord(@"Folder")], app.accessibilityLabel);
  __block BOOL landed = NO;
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"clicked"] && [message[@"name"] isEqual:@"app"]) landed = [message[@"found"] boolValue];
  });
  [hub pokeClick:@"app"];
  MVPump(0.1);
  MVTapEmits(nil);
  MVCheck(@"tools: a test's click finds a field by its name, as it does in a device's window", landed, nil);
  NSButton *save = MVFindControl(top, @"run:baseline");
  MVCheck(@"tools: a button that lacks something stands in its place, dimmed, and says what under the pointer and to VoiceOver", !save.hiddenOrHasHiddenAncestor && !save.enabled && [save.toolTip isEqual:MVWord(@"Needs an app")] && [save.accessibilityHelp isEqual:MVWord(@"Needs an app")], [NSString stringWithFormat:@"hidden %d, enabled %d, %@, heard %@", save.hiddenOrHasHiddenAncestor, save.enabled, save.toolTip, save.accessibilityHelp]);
  NSString *choose = MVWord(@"Choose the app and the device these tools work on. The pool has devices of its own.");
  MVCheck(@"tools: what is still to choose is said once on the page, over its rows, and by no row", [wordsOf(hub) componentsSeparatedByString:choose].count == 2 && !says(hub, @"Needs an app") && !says(hub, @"Needs a device") && !says(hub, @"Needs a folder"), wordsOf(hub));
  MVCheck(@"tools: a row that lacks something asks nothing", clicked(hub, @"run:baseline") == nil, nil);
  NSScrollView *scrolls = labelSaying(top, choose).enclosingScrollView;
  MVCheck(@"tools: nothing floats over the page", scrolls && tools.subviews.count == 1 && tools.subviews.firstObject == scrolls, tools.subviews.description);
  [tools chooseApp:@"com.example.app" folder:@"/flows"];
  [tools fillDevice:@{@"id": @"S", @"serial": @"S", @"name": @"A Simulator", @"kind": @"simulator"}];
  for (NSString *name in @[@"baseline", @"compare", @"why", @"survey", @"flows", @"timeline", @"flight", @"measure", @"dashboard", @"tools", @"clients-preview", @"update-check", @"update"]) {
    NSDictionary *asked = clicked(hub, [@"run:" stringByAppendingString:name]);
    MVCheck([@"tools: a click runs " stringByAppendingString:name], [asked[@"do"] isEqual:@"run"] && [asked[@"name"] isEqual:name], asked.description);
  }
  NSDictionary *run = clicked(hub, @"run:flows");
  MVCheck(@"tools: a run takes the app, device and folder chosen", [run[@"device"] isEqual:@"S"] && [run[@"folder"] isEqual:@"/flows"] && [run[@"app"] isEqual:@"com.example.app"], run.description);
  NSDictionary *none = clicked(hub, @"appList");
  MVCheck(@"tools: behind others, the list of apps opens no menu on a person's screen", none == nil, none.description);
  [tools appPicked:[[NSMenuItem alloc] initWithTitle:@"com.example.picked" action:nil keyEquivalent:@""]];
  MVCheck(@"tools: an app picked from the list is the app a run takes", [clicked(hub, @"run:flows")[@"app"] isEqual:@"com.example.picked"], nil);
  [tools chooseApp:@"com.example.app" folder:@"/flows"];
  [hub showClients:@{@"run": @{@"name": @"compare", @"started": @YES, @"command": @"appdyno perf compare --app com.example.app"}}];
  [hub showClients:@{@"run": @{@"name": @"compare", @"text": @"launch 553 ms slower\n"}}];
  MVPump(0.1);
  MVCheck(@"tools: something turns while a run is under way", turning(hub.room.window.contentView), nil);
  checkRunWait(hub, @"compare");
  MVCheck(@"tools: a log stays behind Show Details", ![wordsOf(hub) containsString:@"launch 553 ms slower"], wordsOf(hub));
  [hub pokeClick:@"details:compare"];
  MVPump(0.1);
  MVCheck(@"tools: which shows the command and what came back", [wordsOf(hub) containsString:@"launch 553 ms slower"] && [wordsOf(hub) containsString:@"perf compare"], wordsOf(hub));
  for (int line = 0; line < 30; line++) [hub showClients:@{@"run": @{@"name": @"compare", @"text": [NSString stringWithFormat:@"line %d\n", line]}}];
  MVPump(0.1);
  MVCheck(@"tools: a long run keeps its command in sight, and its newest lines", [wordsOf(hub) containsString:@"appdyno perf compare"] && [wordsOf(hub) containsString:@"line 29"] && ![wordsOf(hub) containsString:@"line 3\n"], nil);
  NSDictionary *stop = clicked(hub, @"run:compare");
  MVCheck(@"tools: a run under way has Stop", [stop[@"stop"] boolValue] && [stop[@"name"] isEqual:@"compare"], stop.description);
  [hub showClients:@{@"run": @{@"name": @"compare", @"code": @1, @"verdict": @"regression"}}];
  MVPump(0.1);
  MVCheck(@"tools: the gate's refusal is said in words", says(hub, @"Regression found"), wordsOf(hub));
  [hub showClients:@{@"run": @{@"name": @"compare", @"code": @0, @"verdict": @"unjudged"}}];
  MVPump(0.1);
  MVCheck(@"tools: what it could not judge is no pass, whatever the exit code", says(hub, @"Could not judge") && !says(hub, @"No regression"), wordsOf(hub));
  [hub showClients:@{@"run": @{@"name": @"compare", @"code": @1, @"verdict": @"unjudged"}}];
  MVPump(0.1);
  MVCheck(@"tools: and no regression either", says(hub, @"Could not judge") && !says(hub, @"Regression found"), wordsOf(hub));
  [hub showClients:@{@"run": @{@"name": @"compare", @"code": @0, @"verdict": @"clear"}}];
  MVPump(0.1);
  MVCheck(@"tools: only a clear answer is a pass", says(hub, @"No regression"), wordsOf(hub));
  MVCheck(@"tools: and nothing turns once it has ended: a window at rest stays at rest", !turning(hub.room.window.contentView), nil);
  [hub showClients:@{@"run": @{@"name": @"baseline", @"started": @YES, @"command": @"appdyno perf baseline"}}];
  [hub showClients:@{@"run": @{@"name": @"baseline", @"code": @1}}];
  MVPump(0.1);
  MVCheck(@"tools: a baseline short of runs says so, and is no failure", says(hub, @"Saved, but it needs more runs to compare with.") && !says(hub, @"It failed."), wordsOf(hub));
  // a failure's reason is in what the command said, which stands open under it, and is put away as the row runs again
  NSButton *details = MVFindControl(hub.room.window.contentView, @"details:survey");
  [hub showClients:@{@"run": @{@"name": @"survey", @"started": @YES, @"command": @"appdyno perf survey"}}];
  [hub showClients:@{@"run": @{@"name": @"survey", @"text": @"no heap: the app is not running\n"}}];
  MVPump(0.1);
  BOOL behind = ![wordsOf(hub) containsString:@"no heap"];
  [hub showClients:@{@"run": @{@"name": @"survey", @"code": @2}}];
  MVPump(0.1);
  MVCheck(@"tools: a command that failed says so, with what it said open under it", behind && says(hub, @"It failed.") && [wordsOf(hub) containsString:@"no heap"] && [details.title isEqual:MVWord(@"Hide Details")], [wordsOf(hub) stringByAppendingFormat:@" // %@", details.title]);
  [hub showClients:@{@"run": @{@"name": @"survey", @"started": @YES, @"command": @"appdyno perf survey"}}];
  MVPump(0.1);
  BOOL away = ![wordsOf(hub) containsString:@"no heap"] && [details.title isEqual:MVWord(@"Show Details")];
  [hub showClients:@{@"run": @{@"name": @"survey", @"code": @2}}];
  MVPump(0.1);
  MVCheck(@"tools: run again, it puts that away, and one that said nothing shows its command", away && [wordsOf(hub) containsString:@"$ appdyno perf survey"] && ![wordsOf(hub) containsString:@"no heap"], [wordsOf(hub) stringByAppendingFormat:@" // %@", details.title]);
  [hub showClients:@{@"run": @{@"name": @"dashboard", @"started": @YES, @"command": @"appdyno perf dashboard"}}];
  [hub showClients:@{@"run": @{@"name": @"dashboard", @"code": @0, @"file": @"/x/index.html"}}];
  MVPump(0.1);
  MVCheck(@"tools: a dashboard opens as it is done, and no page opens from a test", [MVLastOpened() isEqual:@"/x/index.html"], MVLastOpened());
  // the page is opened by one button and written anew by the other: both were Open
  NSButton *openPage = MVFindControl(hub.room.window.contentView, @"open:dashboard"), *create = MVFindControl(hub.room.window.contentView, @"run:dashboard");
  MVCheck(@"tools: with its page there, the dashboard's two buttons have two names", [openPage.title isEqual:MVWord(@"Open")] && !openPage.hiddenOrHasHiddenAncestor && [create.title isEqual:MVWord(@"Create")], [NSString stringWithFormat:@"%@, %@", openPage.title, create.title]);
  NSTextField *meta = [[tools valueForKey:@"_rows"][@"dashboard"] valueForKey:@"_meta"];
  MVCheck(@"tools: a run that took no second says no time", meta && ![meta.stringValue containsString:MVFormat(@"%@ s", @[@"0"])], meta.stringValue);
  [hub showClients:@{@"run": @{@"name": @"timeline", @"started": @YES, @"command": @"appdyno timeline"}}];
  [hub showClients:@{@"run": @{@"name": @"timeline", @"code": @0, @"file": @"/x/timeline.html", @"count": @{@"frames": @1800}}}];
  MVPump(0.1);
  MVCheck(@"tools: a result is a person's sentence, with its device", says(hub, @"Timeline saved, with 1800 frames.") && [wordsOf(hub) containsString:@"A Simulator"] && ![wordsOf(hub) containsString:@"0 steps"], wordsOf(hub));
  MVPump(0.1);
  [hub pokeClick:@"open:timeline"];
  MVPump(0.1);
  MVCheck(@"tools: any other page waits for a click", [MVLastOpened() isEqual:@"/x/timeline.html"], MVLastOpened());
  // a measure around a person's tests ends at their Stop: with its page that is its end, and without one only a stop
  [hub showClients:@{@"run": @{@"name": @"measure", @"started": @YES, @"command": @"appdyno measure --until-stopped"}}];
  [hub showClients:@{@"run": @{@"name": @"measure", @"code": @0, @"stopped": @YES, @"file": @"/x/measure/index.html"}}];
  MVPump(0.1);
  NSString *opens = MVFoundAs(MVFindControl(hub.room.window.contentView, @"open:measure"), hub.room.window.contentView);
  MVCheck(@"tools: a measure stopped with its page says it measured", says(hub, @"Measured. Open shows what the app did.") && [opens isEqual:@"stands"], [NSString stringWithFormat:@"Open %@: %@", opens, wordsOf(hub)]);
  [hub showClients:@{@"run": @{@"name": @"measure", @"started": @YES, @"command": @"appdyno measure --until-stopped"}}];
  [hub showClients:@{@"run": @{@"name": @"measure", @"code": @0, @"stopped": @YES}}];
  MVPump(0.1);
  MVCheck(@"tools: and stopped with none, only that it stopped", !says(hub, @"Measured. Open shows what the app did.") && MVFindControl(hub.room.window.contentView, @"open:measure").hidden, wordsOf(hub));
  // a test run's page, its record beside it, opens on the run page
  NSString *runFolder = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-tools-%d/My Flows/appdyno-artifacts", getpid()]];
  [NSFileManager.defaultManager createDirectoryAtPath:runFolder withIntermediateDirectories:YES attributes:nil error:NULL];
  NSString *page = [runFolder stringByAppendingPathComponent:@"index.html"];
  for (NSString *file in @[page, [runFolder stringByAppendingPathComponent:@"run.json"]]) [@"{}" writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:NULL];
  [hub showClients:@{@"run": @{@"name": @"flows", @"started": @YES, @"command": @"appdyno test"}}];
  [hub showClients:@{@"run": @{@"name": @"flows", @"code": @1, @"file": page}}];
  MVPump(0.1);
  [hub pokeClick:@"open:flows"];
  MVPump(0.2);
  MVCheck(@"tools: Run Flows' Open shows a run's page on the run page", [MVRunPage.shown.file isEqual:page], MVRunPage.shown.file);
  [NSFileManager.defaultManager removeItemAtPath:runFolder.stringByDeletingLastPathComponent.stringByDeletingLastPathComponent error:NULL];
  [hub showClients:@{@"run": @{@"name": @"clients-preview", @"started": @YES, @"command": @"appdyno install --dry-run"}}];
  [hub showClients:@{@"run": @{@"name": @"clients-preview", @"text": @"+ a line\n"}}];
  [hub showClients:@{@"run": @{@"name": @"clients-preview", @"code": @0}}];
  MVPump(0.1);
  MVCheck(@"tools: one button: it shows the lines, and then adds them", [wordsOf(hub) containsString:@"+ a line"] && [clicked(hub, @"run:clients-preview")[@"name"] isEqual:@"clients"], wordsOf(hub));
  MVCheck(@"tools: PATH stands out of a run that is not the app's", MVFindControl(hub.room.window.contentView, @"run:path-on") == nil, nil);
  [hub showClients:@{@"apps": @[@"com.kept.app"],
                     @"fromApp": @YES}];
  MVPump(0.1);
  MVCheck(@"tools: PATH is offered only from the app", [clicked(hub, @"run:path-on")[@"name"] isEqual:@"path-on"], nil);
  MVCheck(@"tools: and comes off the same way", [clicked(hub, @"run:path-off")[@"name"] isEqual:@"path-off"], nil);
  MVCheck(@"tools: the app, which carries its own trace processor, offers none to get", MVFindControl(hub.room.window.contentView, @"run:tools") == nil, nil);
  [hub pokeClick:@"chooseFolder"];
  MVPump(0.1);
  MVCheck(@"tools: Choose asks for a folder, and takes no keyboard from a test", [MVLastOpened() isEqual:@"folder panel"], MVLastOpened());
}
