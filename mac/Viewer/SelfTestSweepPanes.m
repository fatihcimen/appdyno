// The Inspector's Apps, Logs, Data and Accessibility panes in the states a person meets past the first one each shows:
// the apps awaited, one chosen with what is done to it, and a filter that finds none; the app's first line awaited and a
// search that counts; a search of the app's data that finds nothing, a key that a write would quit the app for, and a
// table's rows under their columns; the log and the data at Large text; findings with their chips, a check with settings
// under way with its Stop, and what Check With Settings… and Update Baseline… ask first. Each is looked at as the sweep
// looks at a surface, in a window of its own, so that the sweep's own pictures of the panes stand as they were.
#import "AppsPane.h"
#import "AuditPane.h"
#import "Choices.h"
#import "DataPane.h"
#import "LogPane.h"
#import "SelfTestAudit.h"
#import "WindowParts.h"

static void typed(NSSearchField *field, NSString *words) {
  field.stringValue = words;
  [NSApp sendAction:field.action to:field.target from:field];
}

/// A pane shown, the window at the size asked again, as the Inspector opening fits it to its device.
static void showing(MVWindow *window, NSInteger pane, NSSize size) {
  [window showPane:pane];
  [window.nsWindow setContentSize:size];
  MVPump(0.05);
}

static void appsStates(MVWindow *window, NSSize size) {
  showing(window, MVPaneApps, size);
  MVSweepLook(window.nsWindow, @"window: apps, reading them");
  [window.inspector showApps:@{@"apps": @[@{@"id": @"dev.appdyno.fixture",
                                            @"name": @"appdyno fixture",
                                            @"own": @YES}]}];
  NSScrollView *list = [window.inspector.apps valueForKey:@"_apps"];
  [(NSTableView *)list.documentView selectRowIndexes:[NSIndexSet indexSetWithIndex:0] byExtendingSelection:NO];
  MVSweepLook(window.nsWindow, @"window: apps, one chosen");
  typed([window.inspector.apps valueForKey:@"_filter"], @"Shop Preview Build");
  MVSweepLook(window.nsWindow, @"window: apps, no app matches");
}

static void logsStates(MVWindow *window, NSSize size) {
  showing(window, MVPaneLogs, size);
  MVLogPane *logs = window.inspector.logs;
  [logs show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"appdyno fixture"}];
  MVSweepLook(window.nsWindow, @"window: logs, waiting for the first line");
  [logs show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"I Feed: the feed loaded 24 items"},
                           @{@"text": @"E Feed: the feed failed to load, retrying in 2 s", @"level": @"error"},
                           @{@"text": @"I Cart: 3 items, the total updated"}]}];
  typed([logs valueForKey:@"_search"], @"feed");
  MVSweepLook(window.nsWindow, @"window: logs, searched");
}

static void dataStates(MVWindow *window, NSSize size) {
  showing(window, MVPaneData, size);
  MVDataPane *data = window.inspector.data;
  NSString *app = @"dev.appdyno.fixture";
  [data show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"files",
               @"app": app,
               @"entries": @[@{@"path": @"Library",
                               @"size": @"56 KB",
                               @"folder": @YES,
                               @"files": @3},
                             @{@"path": @"Library/Caches/feed.json", @"size": @"12 KB"}]}];
  typed([data valueForKey:@"_search"], @"invoice-2026");
  MVSweepLook(window.nsWindow, @"window: data, no match");
  typed([data valueForKey:@"_search"], @"");
  [data choosePart:MVDataPrefs];
  [data show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"prefs",
               @"app": app,
               @"appName": @"appdyno fixture",
               @"files": @[@{@"name": app,
                             @"prefs": @[@{@"key": @"onboarding_seen", @"type": @"bool", @"value": @"true"}]}]}];
  [data choose:[NSString stringWithFormat:@"p:%@\nonboarding_seen", app]];
  MVSweepLook(window.nsWindow, @"window: data, a key chosen");
  [data choosePart:MVDataSql];
  [data show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"databases/orders.db"},
               @"columns": @[@"id", @"title", @"state", @"total"],
               @"rows": @[@[@"1", @"Weekly groceries, delivered to the door", @"delivered", @"42.50"], @[@"2", @"Coffee beans", @"on its way", @"9.90"]],
               @"more": @YES}];
  MVSweepLook(window.nsWindow, @"window: data, a table's rows");
}

/// The sheet the window stands under now looked at, then answered `answer`.
static void sheetLooked(MVWindow *window, NSString *surface, NSModalResponse answer) {
  NSWindow *sheet = window.nsWindow.attachedSheet;
  if (!sheet) return MVSweepMissing(surface);
  MVSweepLook(sheet, surface);
  [window.nsWindow endSheet:sheet returnCode:answer];
  MVPump(0.05);
}

static void accessibilityStates(MVWindow *window, NSSize size) {
  showing(window, MVPaneAccessibility, size);
  MVAuditPane *pane = window.inspector.audit;
  NSString *file = @"/Users/me/Projects/Shop/.appdyno/a11y-baseline.json";
  NSMutableDictionary *audit = [MVAuditCounted(MVAuditOf(4), 0, 14, 8, 4) mutableCopy];
  audit[@"baselineFile"] = file;
  audit[@"at"] = @1790000000000;
  [pane show:audit];
  MVSweepLook(window.nsWindow, @"window: accessibility, findings and their chips");
  [pane show:@{@"op": @"audit",
               @"state": @"moving",
               @"standard": @"wcag22-aa",
               @"issues": @[]}];
  MVSweepLook(window.nsWindow, @"window: accessibility, a screen that keeps changing");
  [pane show:audit];
  id<MVAsks> answers = [window.inspector answering:@"accessibility"];
  [answers show:@{@"op": @"answer", @"name": @"accessibility", @"sweep": @"running"}];
  [answers show:@{@"op": @"answer", @"name": @"accessibility", @"line": @"Text 2.0: checking"}];
  MVSweepLook(window.nsWindow, @"window: accessibility, checking with settings");
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"sweep": @"stopped",
                  @"ok": @NO,
                  @"text": @"stopped"}];
  // in a narrow window the Inspector is put away, and no click reaches it
  [(NSButton *)MVFindControl(pane, @"auditSweep") performClick:nil];
  MVPump(0.1);
  // Check is first, Cancel second
  sheetLooked(window, @"sheet: check with settings", NSAlertSecondButtonReturn);
  [pane show:@{@"op": @"answer",
               @"name": @"accessibility",
               @"baselinePreview": @{@"ok": @YES,
                                     @"file": file,
                                     @"added": @[@"f0", @"f1"],
                                     @"removed": @[@{@"id": @"x9pa",
                                                     @"rule": @"text-contrast",
                                                     @"criteria": @[@"1.4.11"],
                                                     @"anchor": @"#icon_back"}]}}];
  // put away by Cancel, the second
  sheetLooked(window, @"sheet: update the baseline file", NSAlertSecondButtonReturn);
}

/// Settings › Text at Large: the log searched and a table's rows, as the states before left them, grown.
static void largeStates(MVWindow *window, NSSize size) {
  MVSetPaneText(MVPaneTextLarge);
  showing(window, MVPaneLogs, size);
  MVSweepLook(window.nsWindow, @"window: logs, at Large text");
  showing(window, MVPaneData, size);
  MVSweepLook(window.nsWindow, @"window: data, a table's rows at Large text");
  [window.inspector.data choosePart:MVDataFiles];
  MVSweepLook(window.nsWindow, @"window: data, files at Large text");
  MVSetPaneText(MVPaneTextSmall);
}

void MVSweepPanes(NSAppearanceName appearance, NSSize size, BOOL large) {
  // what the panes send their parent stays here
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  window.poses = YES;
  [window configure:@{@"title": @"iPhone 17",
                      @"look": @{@"name": @"iPhone 17", @"frame": @{@"model": @"iPhone 17", @"platform": @"ios"}}}];
  [window setPicture:CGSizeMake(1206, 2622)];
  window.nsWindow.appearance = [NSAppearance appearanceNamed:appearance];
  [window.nsWindow setContentSize:size];
  appsStates(window, size);
  logsStates(window, size);
  dataStates(window, size);
  if (large) largeStates(window, size);
  accessibilityStates(window, size);
  [window.nsWindow orderOut:nil];
  MVTapEmits(nil);
}
