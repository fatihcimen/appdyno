// The keys and the places of an alert's buttons, in English and in Turkish: the act stands at the end with Cancel before
// it, Escape is Cancel's, and Return does nothing where the act destroys or gives a device away. AppKit does each of them
// for a button titled Cancel in English, and for no other word.
#import "AppsPane.h"
#import "AuditPane.h"
#import "DataPane.h"
#import "NetworkPane.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestSettings.h"
#import "SettingsParts.h"
#import "WindowParts.h"
#import "Words.h"

@interface MVDataPane (Asks)
- (void)ask:(NSString *)question about:(NSString *)lost yes:(NSString *)yes named:(NSString *)name then:(void (^)(void))then;
@end

/// The buttons of an alert that show, from its start to its end.
static NSArray<NSButton *> *buttonsOf(NSWindow *sheet) {
  NSMutableArray<NSButton *> *buttons = [NSMutableArray array];
  NSMutableArray<NSView *> *left = [NSMutableArray arrayWithObject:sheet.contentView];
  while (left.count) {
    NSView *at = left.lastObject;
    [left removeLastObject];
    if (at.isHidden) continue;
    if ([at isKindOfClass:NSButton.class] && at.identifier.length && ((NSButton *)at).title.length && ![((NSButton *)at).cell isKindOfClass:NSPopUpButtonCell.class] && ((NSButton *)at).action) [buttons addObject:(NSButton *)at];
    [left addObjectsFromArray:at.subviews];
  }
  [buttons sortUsingComparator:^NSComparisonResult(NSButton *a, NSButton *b) {
    return [@(NSMinX([a convertRect:a.bounds toView:nil])) compare:@(NSMinX([b convertRect:b.bounds toView:nil]))];
  }];
  return buttons;
}

/// A key as the window in use gets it: its buttons' keys first, then the window itself.
static void press(NSWindow *sheet, NSString *key, unsigned short code) {
  MVSheetPoseKey(sheet, ^{
    NSEvent *event = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:sheet.windowNumber context:nil characters:key charactersIgnoringModifiers:key isARepeat:NO keyCode:code];
    if (![sheet performKeyEquivalent:event]) [sheet sendEvent:event];
  });
  MVPump(0.4);
}

void MVCheckAlertKeys(NSString *name, NSWindow *on, NSString *act, BOOL returnActs) {
  NSWindow *sheet = MVSheetIn(on, NULL);
  if (!sheet) return MVCheck([NSString stringWithFormat:@"alerts: %@ asks", name], NO, @"no sheet stood");
  NSArray<NSButton *> *buttons = buttonsOf(sheet);
  NSMutableArray<NSString *> *order = [NSMutableArray array];
  NSButton *cancel = nil;
  for (NSButton *one in buttons) {
    [order addObject:[NSString stringWithFormat:@"%@ [%@]", one.title, [one.keyEquivalent isEqual:@"\r"] ? @"return" : [one.keyEquivalent isEqual:@"\e"] ? @"escape"
                                                                                                                                                         : one.keyEquivalent]];
    if ([one.title isEqual:MVWord(@"Cancel")]) cancel = one;
  }
  NSString *returns = sheet.defaultButtonCell.controlView.identifier ?: @"none";
  press(sheet, @"\r", 36);
  BOOL stands = on.attachedSheet == sheet;
  if (stands) press(sheet, @"\e", 53);
  BOOL left = on.attachedSheet == sheet;
  if (left) [on endSheet:sheet returnCode:NSModalResponseAbort];
  MVPump(0.2);
  NSString *said = [NSString stringWithFormat:@"%@; Return is %@'s and left it %@; Escape left it %@", [order componentsJoinedByString:@" | "], returns, stands ? @"standing" : @"gone", left ? @"standing" : @"gone"];
  BOOL ends = [buttons.lastObject.identifier isEqual:act] && cancel && buttons.count > 1;
  MVCheck([NSString stringWithFormat:@"alerts: %@ ends in its act, Escape is Cancel's%@", name, returnActs ? @"" : @", and Return does nothing"], ends && (returnActs ? [returns isEqual:act] : [returns isEqual:@"none"] && stands) && !left, said);
}

static void checkAll(NSString *language) {
  NSMutableArray<NSDictionary *> *acted = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [acted addObject:message];
  });
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"alerts",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  NSWindow *on = window.nsWindow;
  NSString * (^named)(NSString *) = ^(NSString *what) {
    return [NSString stringWithFormat:@"%@, in %@,", what, language];
  };
  [window showPane:MVPaneApps];
  [window.inspector showApps:@{@"apps": @[@{@"id": @"dev.app", @"name": @"Shop"}]}];
  MVList *apps = [window.inspector.apps valueForKey:@"_apps"];
  MVChooseRowForSetUp(apps, @"Shop");
  // as a person's choice tells it, which turns the app's buttons on
  apps.onSelect(apps.selected);
  [acted removeAllObjects];
  // the pane's buttons are placed in a pass after its list
  MVPumpUntil(2, ^BOOL {
    return MVFindControl(window.inspector.apps, @"appRemove") != nil;
  });
  [MVFindControl(window.inspector.apps, @"appRemove") performClick:nil];
  MVCheckAlertKeys(named(@"Remove an app"), on, @"appRemoveConfirm", NO);
  BOOL removed = [[acted valueForKey:@"action"] containsObject:@"remove"];
  MVCheck([NSString stringWithFormat:@"alerts: neither key removes the app, in %@", language], !removed, acted.description);
  [window showPane:MVPaneData];
  __block BOOL lost = NO;
  [window.inspector.data ask:@"Remove greeting?"
                       about:@"The app's value for it is lost, and appdyno does not put it back."
                         yes:@"Remove"
                       named:@"dataRemove"
                        then:^{
                          lost = YES;
                        }];
  MVCheckAlertKeys(named(@"Remove a value of an app's"), on, @"dataRemoveConfirm", NO);
  MVCheck([NSString stringWithFormat:@"alerts: neither key loses the value, in %@", language], !lost, nil);
  [window showPane:MVPaneAccessibility];
  window.inspector.audit.onSend = ^(NSDictionary *message) {
    [acted addObject:message];
  };
  [window.inspector.audit askUpdate:@{@"file": @"/tmp/a.json",
                                      @"added": @[@"7kq2"]}];
  MVCheckAlertKeys(named(@"Update the baseline file"), on, @"auditBaselineWrite", NO);
  [window.inspector.audit askSweep:@[@"text"]];
  MVCheckAlertKeys(named(@"Check with settings"), on, @"auditSweepCheck", YES);
  [window showPane:MVPaneDevice];
  window.inspector.device.onSend = ^(NSDictionary *message) {
    [acted addObject:message];
  };
  [window.inspector.device show:@{@"op": @"answer",
                                  @"name": @"device",
                                  @"ca": @{@"file": @"/tmp/ca.pem", @"who": @"CN=Example", @"valid": @"2026-11-18 to 2027-11-18", @"sha256": @"3F:9A"}}];
  MVCheckAlertKeys(named(@"Trust a certificate"), on, @"certificateTrust", NO);
  // a capture that only counts has no list to save
  [window.inspector.network show:@{@"op": @"network",
                                   @"capturing": @"counters",
                                   @"since": @1793000000000,
                                   @"throttle": @"full",
                                   @"by": @"Acme Agent",
                                   @"rules": @[],
                                   @"entries": @[]}];
  [window.inspector.network performSelector:@selector(ask:) withObject:nil];
  MVCheckAlertKeys(named(@"Stop a capture that only counts"), on.attachedSheet ? on : window.inspector.networkWindow, @"networkStopNow", NO);
  [MVSettings.shared showPane:MVSettingsFigma];
  [MVSettings.shared show];
  NSWindow *settings = MVSettings.shared.window;
  MVSettingsHeard(@{@"op": @"hub",
                    @"figma": @{@"saved": @YES, @"scopes": @[], @"cache": @{@"frames": @0, @"bytes": @0}}});
  NSButton *forget = (NSButton *)MVSettingsShown(@"figmaForget");
  MVCheck([NSString stringWithFormat:@"alerts: the button that asks ends in three points, in %@", language], [forget.title isEqual:MVWord(@"Forget…")] && [forget.title hasSuffix:@"…"], forget.title);
  [forget performClick:nil];
  MVCheckAlertKeys(named(@"Forget the Figma token"), settings, @"figmaForgetSure", NO);
  MVTapEmits(nil);
}

void MVCheckAlerts(void) {
  checkAll(@"English");
  MVTestTurkish(YES);
  [MVSettings.shared.window close];
  [MVSettings.shared setValue:nil forKey:@"window"];
  checkAll(@"Turkish");
  MVTestTurkish(NO);
  [MVSettings.shared.window close];
  [MVSettings.shared setValue:nil forKey:@"window"];
}
