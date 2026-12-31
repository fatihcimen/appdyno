// The Data pane in a window kept behind: each part asked for as it is first chosen, a tree whose folders open, a preview
// of text, a picture and a table, a query, a preference set and removed as the person's own, real values only once the
// person asks, and Reveal in Finder, Save and Add File as what the parent is asked: Finder is not opened here, and nothing
// reaches the Desktop.
#import "DataPane.h"
#import "Present.h"
#import "SelfTest.h"
#import "Toast.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>
#import <objc/message.h>

static NSDictionary *filesSaid(void) {
  return @{@"op": @"answer",
           @"name": @"data",
           @"part": @"files",
           @"app": @"dev.app",
           @"reveal": @YES,
           @"entries": @[
             @{@"path": @"Documents",
               @"size": @"26 B",
               @"folder": @YES,
               @"files": @1},
             @{@"path": @"Documents/notes.json", @"size": @"26 B"},
             @{@"path": @"Library",
               @"size": @"2.2 KB",
               @"folder": @YES,
               @"files": @2},
             @{@"path": @"Library/Caches",
               @"size": @"2.0 KB",
               @"folder": @YES,
               @"files": @1},
             @{@"path": @"Library/Caches/a.png", @"size": @"2.0 KB"},
             @{@"path": @"Library/Preferences",
               @"size": @"218 B",
               @"folder": @YES,
               @"files": @1},
             @{@"path": @"Library/Preferences/dev.app.plist", @"size": @"218 B"},
           ]};
}

static NSDictionary *prefsSaid(BOOL real) {
  return @{@"op": @"answer",
           @"name": @"data",
           @"part": @"prefs",
           @"app": @"dev.app",
           @"hidden": real ? @0 : @1,
           @"unread": @[@"files/datastore/settings.preferences_pb: DataStore, which only the app reads"],
           @"files": @[@{@"name": @"dev.app",
                         @"prefs": @[
                           @{@"key": @"greeting", @"type": @"string", @"value": @"hello"},
                           @{@"key": @"auth_token", @"type": @"string", @"value": real ? @"fixture-not-a-secret" : @"•••"},
                         ]}]};
}

static NSArray<NSString *> *titles(NSArray<MVOutlineRow *> *rows) {
  return [rows valueForKey:@"title"];
}

/// How deep each row on the outline's lines stands.
static NSArray<NSNumber *> *levels(MVDataPane *pane) {
  NSOutlineView *view = ((MVOutline *)[pane valueForKey:@"_tree"]).outlineView;
  NSMutableArray<NSNumber *> *deep = [NSMutableArray array];
  for (NSInteger i = 0; i < view.numberOfRows; i++) [deep addObject:@([view levelForRow:i])];
  return deep;
}

/// A picture of a phone's screen, as the parent copies one out of the app.
static NSString *picture(void) {
  NSString *file = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-data-test-%d.png", getpid()]];
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:1206 pixelsHigh:2622 bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
  [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file atomically:YES];
  return file;
}

static void checkFiles(MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  // the app by its name, and a folder of nothing: it said the data of dev.app, and 0 B, 0 files
  NSMutableDictionary *named = [filesSaid() mutableCopy];
  named[@"appName"] = @"Dev App";
  named[@"entries"] = [named[@"entries"] arrayByAddingObject:@{@"path": @"tmp",
                                                               @"size": @"0 B",
                                                               @"folder": @YES,
                                                               @"files": @0}];
  [pane show:named];
  NSView *roomy = [pane valueForKey:@"_tree"];
  [pane layoutSubtreeIfNeeded];
  MVCheck(@"data: it names the app as a person knows it, says a folder of nothing is empty, and its list takes the pane's room", pane.said.length && [pane.said isEqual:MVFormat(@"The data of %@", @[@"Dev App"])] && [pane.head.line isDescendantOf:pane.head] && [pane.rows.lastObject.detail isEqual:MVWord(@"Empty")] && NSHeight(roomy.frame) > 200, [NSString stringWithFormat:@"%@ | %@ | %.0f of %.0f", pane.said, pane.rows.lastObject.detail, NSHeight(roomy.frame), NSHeight(pane.bounds)]);
  [pane show:filesSaid()];
  MVCheck(@"data: the top of the tree, each folder with what its files come to", [titles(pane.rows) isEqual:(@[@"Documents", @"Library"])] && [pane.rows[1].detail isEqual:MVFormat(@"%@, %@ files", @[@"2.2 KB", @"2"])], [NSString stringWithFormat:@"%@ %@", titles(pane.rows), pane.rows.lastObject.detail]);
  MVTestTurkish(YES);
  NSString *turkish = MVFormat(@"%@, %@ file", @[@"26 B", @"1"]);
  MVTestTurkish(NO);
  MVCheck(@"data: one file is one, in English and Turkish", [pane.rows[0].detail isEqual:@"26 B, 1 file"] && [turkish isEqual:@"26 B, 1 dosya"], [NSString stringWithFormat:@"%@ | %@", pane.rows[0].detail, turkish]);
  NSTextField *hint = [pane valueForKey:@"_hint"];
  NSStackView *column = (NSStackView *)[[pane valueForKey:@"_card"] superview];
  // what it reveals: a file's text in the card, and a table's rows in the grid under it, the last of them
  NSUInteger card = [column.arrangedSubviews indexOfObject:[pane valueForKey:@"_card"]], grid = [column.arrangedSubviews indexOfObject:[pane valueForKey:@"_gridPart"]], real = [column.arrangedSubviews indexOfObject:[pane valueForKey:@"_realBox"]];
  MVCheck(@"data: with nothing chosen the card says what to choose, and Show Real Values stands under what it reveals", !hint.hidden && [hint.stringValue isEqual:MVWord(@"Choose a file to see it here")] && card < grid && real == grid + 1, [NSString stringWithFormat:@"%@ %d; real at %lu, the grid at %lu", hint.stringValue, hint.hidden, (unsigned long)real, (unsigned long)grid]);
  [pane choose:@"f:Library"];
  MVOutline *tree = [pane valueForKey:@"_tree"];
  NSUInteger closed = pane.rows.count;
  // a double-click on it, as its triangle: this test's click reaches no table, and the outline's own action is called
  [pane openRow:nil];
  MVCheck(@"data: a folder chosen stands chosen, as what Save and Add File act on, and opens under itself as it is double-clicked", closed == 2 && [titles(pane.rows) isEqual:(@[@"Documents", @"Library", @"Caches", @"Preferences"])] && [levels(pane) isEqual:(@[@0, @0, @1, @1])] && [tree.selected.key isEqual:@"f:Library"] && [[[pane valueForKey:@"_pull"] title] isEqual:MVFormat(@"Save “%@”", @[@"Library"])], [NSString stringWithFormat:@"%lu closed; %@, chosen %@", (unsigned long)closed, titles(pane.rows), tree.selected.key]);
  [sent removeAllObjects];
  [pane choose:@"f:Documents/notes.json"];
  [pane show:@{@"op": @"answer", @"name": @"data", @"opened": @"Documents/notes.json", @"size": @"26 B", @"text": @"{\"notes\":[\"milk\"]}"}];
  MVCheck(@"data: a file chosen is asked for, and its text shown", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"dataOpen", @"path": @"Documents/notes.json"})] && [pane.preview hasSuffix:@"{\"notes\":[\"milk\"]}"], pane.preview);
  NSString *file = picture();
  [pane choose:@"f:Library/Caches/a.png"];
  [pane.window layoutIfNeeded];
  CGFloat wide = NSWidth(pane.frame);
  [pane show:@{@"op": @"answer", @"name": @"data", @"opened": @"Library/Caches/a.png", @"size": @"2.0 KB", @"picture": file}];
  MVCheck(@"data: a picture shows as itself", [pane.preview isEqual:@"picture: Library/Caches/a.png"], pane.preview);
  [pane.window layoutIfNeeded];
  MVCheck(@"data: a phone's screen opened leaves the pane as wide as it stood, where its own width held the Inspector at its widest", fabs(NSWidth(pane.frame) - wide) < 0.5, [NSString stringWithFormat:@"%.0f, then %.0f", wide, NSWidth(pane.frame)]);
  // its pixels as they are held: an image's representation says them at the size it is drawn at
  NSImage *shown = ((NSImageView *)[pane valueForKey:@"_picture"]).image;
  CGImageRef kept = [shown CGImageForProposedRect:NULL context:nil hints:nil];
  CGFloat scale = 1;
  for (NSScreen *screen in NSScreen.screens) scale = MAX(scale, screen.backingScaleFactor);
  MVCheck(@"data: a phone's screen is held at the size the card draws it, and says its own", kept && CGImageGetHeight(kept) <= ceil(170 * scale) && NSEqualSizes(shown.size, NSMakeSize(1206, 2622)), [NSString stringWithFormat:@"%zux%zu of %@", CGImageGetWidth(kept), CGImageGetHeight(kept), NSStringFromSize(shown.size)]);
  [NSFileManager.defaultManager removeItemAtPath:file error:nil];
  [sent removeAllObjects];
  [pane choose:@"f:Documents/notes.json"];
  [pane pushFile:@"/tmp/appdyno-in.txt"];
  MVCheck(@"data: a file pushed goes in the folder of the file chosen", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"dataPush", @"app": @"dev.app", @"file": @"/tmp/appdyno-in.txt", @"folder": @"Documents"})], sent.description);
  [pane show:@{@"op": @"answer", @"name": @"data", @"reveal": @"/tmp/appdyno-container"}];
  MVCheck(@"data: Reveal in Finder shows what the parent names, and is offered on a simulator", [pane.revealed isEqual:@"/tmp/appdyno-container"] && ![[pane valueForKey:@"_reveal"] isHidden], pane.revealed);
}

static void checkPrefs(MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [sent removeAllObjects];
  [pane choosePart:MVDataPrefs];
  MVCheck(@"data: Preferences asks for them as it is first chosen", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"dataRead", @"part": @"prefs"})], sent.description);
  [pane show:prefsSaid(NO)];
  MVCheck(@"data: each file's keys under its name, a secret's value hidden, and how many were, one a value, then what it does not read", [titles(pane.rows) isEqual:(@[@"dev.app", @"greeting", @"auth_token", MVWord(@"Not read"), @"files/datastore/settings.preferences_pb: DataStore, which only the app reads"])] && [pane.rows[2].detail containsString:@"•••"] && [pane.said isEqual:@"The data of dev.app: 1 value hidden as a secret"], [NSString stringWithFormat:@"%@ %@", titles(pane.rows), pane.said]);
  MVCheck(@"data: real values are not shown until a person asks", !pane.real, nil);
  [sent removeAllObjects];
  [pane showReal:YES];
  MVCheck(@"data: Show Real Values says so to the parent and reads the preferences again", pane.real && [sent.firstObject isEqual:(@{@"op": @"control",
                                                                                                                                     @"name": @"dataReal",
                                                                                                                                     @"on": @YES})] &&
                                                                                               [sent.lastObject[@"name"] isEqual:@"dataRead"],
          sent.description);
  [pane show:prefsSaid(YES)];
  MVCheck(@"data: a real value shows once asked for", [pane.rows[2].detail containsString:@"fixture-not-a-secret"], pane.rows[2].detail);
  [pane choose:@"p:dev.app\ngreeting"];
  [sent removeAllObjects];
  [pane setChosen:@"hi"];
  [pane setChosen:nil];
  MVCheck(@"data: a key set to a value, and removed with none, as the person's own, for the app it shows", sent.count == 2 && [sent.firstObject isEqual:(@{@"op": @"control", @"name": @"dataSet", @"app": @"dev.app", @"file": @"dev.app", @"key": @"greeting", @"value": @"hi"})] && sent.lastObject[@"value"] == nil && [sent.lastObject[@"key"] isEqual:@"greeting"], sent.description);
  // its key's last line was taken for the key: another of that name was set, or removed
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"prefs",
               @"app": @"dev.app",
               @"files": @[@{@"name": @"dev.app",
                             @"prefs": @[@{@"key": @"sent to\ngreeting", @"type": @"string", @"value": @"both"}, @{@"key": @"greeting", @"type": @"string", @"value": @"hello"}]}]}];
  [pane choose:@"p:dev.app\nsent to\ngreeting"];
  [sent removeAllObjects];
  [pane setChosen:nil];
  MVCheck(@"data: a key of two lines is shown and removed whole, and not another of its last line's name", [pane.preview hasSuffix:@"both"] && [sent.lastObject[@"file"] isEqual:@"dev.app"] && [sent.lastObject[@"key"] isEqual:@"sent to\ngreeting"], [NSString stringWithFormat:@"%@ | %@", pane.preview, sent]);
  // a file of no keys stood as its name alone, as if they were still to come
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"prefs",
               @"app": @"dev.app",
               @"files": @[@{@"name": @"dev.app",
                             @"prefs": @[]}]}];
  MVCheck(@"data: a preferences file of no keys says it is empty, with nothing to open", [titles(pane.rows) isEqual:(@[@"dev.app"])] && [pane.rows[0].detail isEqual:MVWord(@"Empty")] && !pane.rows[0].children, titles(pane.rows).description);
}

/// One database's tables, as the parent tells them.
static NSDictionary *fixtureSql(void) {
  return @{@"op": @"answer",
           @"name": @"data",
           @"part": @"sql",
           @"app": @"dev.app",
           @"databases": @[@{@"path": @"databases/fixture.db",
                             @"tables": @[@{@"name": @"notes",
                                            @"rows": @3},
                                          @{@"name": @"meta",
                                            @"rows": @1}]}]};
}

static void checkSql(MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [sent removeAllObjects];
  [pane choosePart:MVDataSql];
  [pane show:fixtureSql()];
  MVCheck(@"data: Databases lists each database by its file's name, its path in its help, and its tables with their rows, one a row", [sent.firstObject[@"part"] isEqual:@"sql"] && [titles(pane.rows) isEqual:(@[@"fixture.db", @"notes", @"meta"])] && [pane.rows[0].help isEqual:@"databases/fixture.db"] && [pane.rows[1].detail isEqual:@"3 rows"] && [pane.rows[2].detail isEqual:@"1 row"], [NSString stringWithFormat:@"%@ %@", titles(pane.rows), [pane.rows valueForKey:@"detail"]]);
  NSDictionary *cache = @{@"path": @"Library/Caches/dev.app/Cache.db",
                          @"system": @YES,
                          @"tables": @[]};
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"sql",
               @"app": @"dev.app",
               @"databases": @[cache]}];
  MVCheck(@"data: a database the system keeps for the app is named as the system's", [titles(pane.rows) isEqual:@[MVFormat(@"%@, kept by the system", @[@"Cache.db"])]], titles(pane.rows).description);
  [pane show:fixtureSql()];
  [sent removeAllObjects];
  [pane query:@"SELECT count(*) AS n FROM notes"];
  MVCheck(@"data: a query goes to the only database there is", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"dataQuery", @"path": @"databases/fixture.db", @"query": @"SELECT count(*) AS n FROM notes"})], sent.description);
  [pane choose:@"t:databases/fixture.db\nnotes"];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"databases/fixture.db", @"name": @"notes"},
               @"columns": @[@"id", @"title"],
               @"rows": @[@[@"1", @"opened"]],
               @"more": @NO}];
  MVDataGrid *grid = [pane valueForKey:@"_grid"];
  NSString *heads = [[grid.tableView.tableColumns valueForKey:@"title"] componentsJoinedByString:@"|"], *count = [[pane valueForKey:@"_gridNote"] stringValue];
  MVCheck(@"data: a table chosen shows its rows under their columns' names, and how many", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"dataTable", @"path": @"databases/fixture.db", @"table": @"notes"})] && [pane.preview isEqual:@"id\ttitle\n1\topened"] && [heads isEqual:@"id|title"] && grid.tableView.numberOfRows == 1 && [count isEqual:MVFormat(@"%@ row", @[@"1"])] && grid.superview && ![[pane valueForKey:@"_gridPart"] isHidden], [NSString stringWithFormat:@"%@ | %@ | %@", pane.preview, heads, count]);
}

/// A folder by a real click on its row; an arrow key moves the choice and opens nothing.
static void checkClicks(MVDataPane *pane) {
  [pane choosePart:MVDataFiles];
  MVOutline *tree = [pane valueForKey:@"_tree"];
  // Documents closed, as the outline keeps it open from the checks before: Up from Library onto an open folder chooses
  // its last file, as on any Mac
  [tree.outlineView collapseItem:[tree.outlineView itemAtRow:0]];
  [tree.window layoutIfNeeded];
  [tree.window displayIfNeeded];
  NSUInteger before = pane.rows.count, library = [titles(pane.rows) indexOfObject:@"Library"];
  NSRect row = [tree.outlineView convertRect:[tree.outlineView rectOfRow:(NSInteger)library] toView:nil];
  // a table chooses no row on a click posted to a window that is not key, and a test's, kept behind, never is: it poses as
  // key around the click, as a person's click makes the window key before the outline sees it
  id<MVKeptBehind> kept = [tree.window conformsToProtocol:@protocol(MVKeptBehind)] ? (id<MVKeptBehind>)tree.window : nil;
  BOOL pose = kept && !kept.poses;
  kept.poses = YES;
  MVRealClick(tree.window, NSMakePoint(NSMidX(row), NSMidY(row)));
  MVPumpUntil(1, ^BOOL {
    return [tree.selected.key isEqual:@"f:Library"];
  });
  if (pose) kept.poses = NO;
  NSString *clicked = @"data: a click on a folder chooses it, and Save names it";
  if (!MVMayClick()) MVSkip(clicked, MVClicksRefusedWhy);
  else MVCheck(clicked, [tree.selected.key isEqual:@"f:Library"] && [[[pane valueForKey:@"_pull"] title] isEqual:MVFormat(@"Save “%@”", @[@"Library"])], tree.selected.key);
  [pane choose:@"f:Library"];
  NSString *up = [NSString stringWithFormat:@"%C", (unichar)NSUpArrowFunctionKey];
  [tree.window makeFirstResponder:tree.outlineView];
  // to the window itself: one behind others, as the self test's are, is not key, and the app hands a key only to that
  [tree.window sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagFunction | NSEventModifierFlagNumericPad timestamp:0 windowNumber:tree.window.windowNumber context:nil characters:up charactersIgnoringModifiers:up isARepeat:NO keyCode:kVK_UpArrow]];
  MVPumpUntil(1, ^BOOL {
    return [tree.selected.key isEqual:@"f:Documents"];
  });
  NSButton *pull = [pane valueForKey:@"_pull"];
  MVCheck(@"data: an arrow key onto a folder chooses it and opens nothing, and Save names what it takes", [tree.selected.key isEqual:@"f:Documents"] && pane.rows.count == before && [pull.title isEqual:MVFormat(@"Save “%@”", @[@"Documents"])], [NSString stringWithFormat:@"%@, chosen %@, %@", titles(pane.rows), tree.selected.key, pull.title]);
}

/// Remove and a push over the app's own file are done at the press, and what the parent can put back is said with Undo.
static void checkBack(MVWindow *window, MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane choosePart:MVDataPrefs];
  [pane choose:@"p:dev.app\ngreeting"];
  [sent removeAllObjects];
  [pane remove:pane];
  MVCheck(@"data: Remove removes the key chosen, at the press", !window.nsWindow.attachedSheet && [sent.lastObject[@"name"] isEqual:@"dataSet"] && [sent.lastObject[@"key"] isEqual:@"greeting"] && !sent.lastObject[@"value"], sent.description);
  // real values turned on dropped the files read before: the parent tells them again
  [pane choosePart:MVDataFiles];
  [pane show:filesSaid()];
  [pane choose:@"f:Documents/notes.json"];
  [sent removeAllObjects];
  [pane pushFile:@"/tmp/appdyno-elsewhere/notes.json"];
  BOOL pushed = !window.nsWindow.attachedSheet && [sent.lastObject[@"name"] isEqual:@"dataPush"];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"ok": @YES,
               @"text": @"Replaced Documents/notes.json in Dev App",
               @"undo": @9,
               @"undoes": @"dataPush"}];
  MVToastView *toast = MVToastOf(window.nsWindow);
  NSString *said = toast.words;
  [toast.action performClick:nil];
  MVCheck(@"data: a file pushed over one of the app's goes at once, and is said with Undo, which asks for the app's own back", pushed && [said isEqual:MVFormat(@"Replaced %@ in %@", @[@"Documents/notes.json", @"Dev App"])] && [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                                                                                                                                                                              @"name": @"undo",
                                                                                                                                                                                                                                                              @"id": @9})] &&
                                                                                                                                   pane.head.band.hidden,
          [NSString stringWithFormat:@"%d “%@” %@", pushed, said, sent.lastObject]);
}

/// The words a person sees in the pane: each label and button that shows, a list's rows with them.
static void shownWords(NSView *view, NSMutableArray<NSString *> *words) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  NSString *said = [view isKindOfClass:NSTextField.class] ? ((NSTextField *)view).stringValue : [view isKindOfClass:NSButton.class] ? ((NSButton *)view).title
                                                                                                                                    : @"";
  if (said.length) [words addObject:said];
  for (NSView *sub in view.subviews) shownWords(sub, words);
}

/// An app whose data the device lets no one read: one line, whole in either language, and nothing a person could not use.
static void checkShut(MVDataPane *pane) {
  NSDictionary *shut = @{@"op": @"answer", @"name": @"data", @"part": @"closed", @"app": @"dev.release", @"appName": @"Release App"};
  NSString *line = @"%@'s data opens only from a debuggable build. Install a debuggable build of yours to see its files, preferences and databases here.";
  [pane show:shut];
  MVPump(0.1);
  MVEmptyState *none = [pane valueForKey:@"_none"];
  NSMutableArray<NSString *> *shown = [NSMutableArray array];
  shownWords(pane, shown);
  MVCheck(@"data: an app no one may read says so by its name, with what to do, whole in the middle of the pane, and shows no part, card or button", [shown isEqual:(@[MVFormat(@"The data of %@", @[@"Release App"]), MVWord(@"This build keeps its data closed"), MVFormat(line, @[@"Release App"])])] && !none.waits, [shown componentsJoinedByString:@" | "]);
  MVTestTurkish(YES);
  [pane show:shut];
  NSString *turkish = none.words.stringValue, *table = MVSentence(MVFormat(line, @[@"Release App"]));
  MVTestTurkish(NO);
  NSString *whole = @"Release App uygulamasının verileri yalnızca debug derlemesinde açılır. Dosyalarını, tercihlerini ve veritabanlarını burada görmek için kendi debug derlemenizi kurun.";
  MVCheck(@"data: in Turkish that line is whole, and no row of another sentence takes it", [turkish isEqual:whole] && ![table containsString:@"üzerinde"], [NSString stringWithFormat:@"%@ | %@", turkish, table]);
  [pane show:filesSaid()];
  // the part a person had chosen stands again; the files and their buttons are the first part's
  [pane choosePart:MVDataFiles];
  MVPump(0.1);
  [shown removeAllObjects];
  shownWords(pane, shown);
  NSString *chosen = [pane valueForKey:@"_chosen"];
  NSString *pull = [chosen hasPrefix:@"f:"] ? MVFormat(@"Save “%@”", @[chosen.lastPathComponent]) : MVWord(@"Save All to Desktop");
  MVCheck(@"data: an app it reads brings its parts, card and buttons back, and the band says no more of the one before", !pane.head.band.said.length && [shown containsObject:MVWord(@"Files")] && [shown containsObject:MVWord(@"Show Real Values")] && [shown containsObject:pull] && [shown containsObject:@"Documents"], [shown componentsJoinedByString:@" | "]);
}

static void checkGroups(MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSPopUpButton *box = [pane valueForKey:@"_containers"];
  BOOL none = box.hidden;
  NSMutableDictionary *grouped = [filesSaid() mutableCopy];
  grouped[@"groups"] = @[@"group.dev.app"];
  [pane show:grouped];
  [sent removeAllObjects];
  [box selectItemAtIndex:1];
  [box sendAction:box.action to:box.target];
  MVCheck(@"data: an app in an App Group offers it beside its own data, and reads the one chosen", none && !box.hidden && box.numberOfItems == 2 && [sent.lastObject[@"name"] isEqual:@"dataRead"] && [sent.lastObject[@"group"] isEqual:@"group.dev.app"], sent.description);
  [pane show:filesSaid()];
}

/// What an element VoiceOver meets answers when asked, where it answers at all: a proxy AppKit stands in for a cell answers
/// some questions only.
static id _Nullable asked(id element, SEL question) {
  return [element respondsToSelector:question] ? ((id (*)(id, SEL))objc_msgSend)(element, question) : nil;
}

/// The first radio group met from `element` on, its children walked as VoiceOver walks them.
static id _Nullable radioGroup(id element) {
  if ([asked(element, @selector(accessibilityRole)) isEqual:NSAccessibilityRadioGroupRole]) return element;
  for (id child in asked(element, @selector(accessibilityChildren))) {
    id group = radioGroup(child);
    if (group) return group;
  }
  return nil;
}

/// What VoiceOver hears of the parts in `pane`, from the pane on: the radio group's name, and each of its radio buttons as
/// its name and whether it is chosen, as "Files 1".
static NSString *heardParts(MVDataPane *pane) {
  id group = radioGroup(pane);
  NSMutableArray<NSString *> *heard = [NSMutableArray arrayWithObject:[NSString stringWithFormat:@"%@:", asked(group, @selector(accessibilityLabel)) ?: @"no radio group"]];
  for (id one in asked(group, @selector(accessibilityChildren))) {
    NSString *title = asked(one, @selector(accessibilityTitle)), *name = title.length ? title : asked(one, @selector(accessibilityLabel));
    id value = asked(one, @selector(accessibilityValue));
    [heard addObject:[NSString stringWithFormat:@"%@ %@ %@", asked(one, @selector(accessibilityRole)), name, value]];
  }
  return [heard componentsJoinedByString:@" "];
}

/// What VoiceOver is to hear of the parts with the one at `chosen` chosen.
static NSString *partsHeard(int chosen) {
  NSMutableArray<NSString *> *each = [NSMutableArray arrayWithObject:[MVWord(@"Data") stringByAppendingString:@":"]];
  NSArray<NSString *> *names = @[@"Files", @"Preferences", @"Databases"];
  for (int i = 0; i < 3; i++) [each addObject:[NSString stringWithFormat:@"%@ %@ %d", NSAccessibilityRadioButtonRole, MVWord(names[i]), i == chosen]];
  return [each componentsJoinedByString:@" "];
}

/// The parts, Files, Preferences and Databases, as VoiceOver meets them walking from the pane: one radio group, each a
/// radio button by its name that says whether it is chosen, and says so again as another is chosen.
static void checkHeard(MVDataPane *pane) {
  [pane choosePart:MVDataFiles];
  NSString *files = heardParts(pane);
  [pane choosePart:MVDataPrefs];
  NSString *prefs = heardParts(pane);
  [pane choosePart:MVDataFiles];
  MVCheck(@"data: VoiceOver meets Files, Preferences and Databases as one radio group, each a radio button by its name that says whether it is chosen", [files isEqual:partsHeard(0)] && [prefs isEqual:partsHeard(1)], [NSString stringWithFormat:@"%@ | then %@", files, prefs]);
}

/// Another app in front: what a person asked to see of the one before, real values and an open file, is not carried to it.
static void checkMoved(MVDataPane *pane) {
  for (NSString *part in @[@"files", @"closed"]) {
    [pane show:filesSaid()];
    [pane choosePart:MVDataFiles];
    [pane choose:@"f:Documents/notes.json"];
    [pane showReal:YES];
    [pane show:@{@"op": @"answer", @"name": @"data", @"opened": @"Documents/notes.json", @"text": @"fixture-not-a-secret"}];
    MVPump(0.05);
    // copied: what a text view gives is its own string, which changes as it does
    NSString *before = [pane.preview copy];
    NSMutableDictionary *other = [filesSaid() mutableCopy];
    other[@"app"] = @"dev.other";
    other[@"part"] = part;
    [pane show:other];
    MVPump(0.05);
    BOOL real = pane.real;
    NSString *after = pane.preview, *chosen = [pane valueForKey:@"_chosen"];
    MVCheck([NSString stringWithFormat:@"data: another app's %@ start hidden, with nothing chosen and none of the last app's file", part], [before containsString:@"fixture-not-a-secret"] && !real && !chosen && ![after containsString:@"fixture-not-a-secret"], [NSString stringWithFormat:@"%@ | %d %@ %@", before, real, chosen, after]);
  }
}

void MVCheckData(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"data",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  MVDataPane *pane = window.inspector.data;
  pane.reveals = NO;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [window showPane:MVPaneData];
  MVPump(0.2);
  MVCheck(@"data: the pane says it shows, which reads the app's files", [sent.firstObject isEqual:(@{@"op": @"paneWatch",
                                                                                                     @"pane": @"data",
                                                                                                     @"on": @YES})],
          sent.description);
  checkFiles(pane, sent);
  checkHeard(pane);
  checkClicks(pane);
  checkPrefs(pane, sent);
  checkBack(window, pane, sent);
  checkSql(pane, sent);
  checkGroups(pane, sent);
  [pane showReal:YES];
  [pane choosePart:MVDataPrefs];
  [pane show:prefsSaid(YES)];
  [sent removeAllObjects];
  [window showPane:MVPaneLogs];
  MVCheck(@"data: hidden, the pane says so and lets real values go", !pane.real && [sent containsObject:(@{@"op": @"paneWatch",
                                                                                                           @"pane": @"data",
                                                                                                           @"on": @NO})],
          sent.description);
  [window showPane:MVPaneData];
  [sent removeAllObjects];
  [pane choosePart:MVDataPrefs];
  MVCheck(@"data: shown again, no real value it read before stands, and it asks anew", pane.rows.count == 0 && [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"dataRead", @"part": @"prefs"})], titles(pane.rows).description);
  MVCheckDataBig(window, pane);
  checkShut(pane);
  checkMoved(pane);
  [window.nsWindow orderOut:nil];
}
