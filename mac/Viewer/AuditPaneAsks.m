// What the Accessibility pane asks a person before it changes anything: a check with settings changes the device's
// settings until each is restored, and Update Baseline writes a file a project keeps. Each says what it will do first,
// by name, and does nothing until the person agrees.
#import "AuditPane.h"
#import "Updates.h"
#import "Words.h"

/// The findings a question names, at most: the rest are counted.
static const NSUInteger kNamed = 6;
/// The sheet's own, so that a second ask waits for the first.
static NSString *const kSheet = @"auditAsk";

@implementation MVAuditPane (Asks)

/// A question on the pane's window; `yes` runs on its act, `names` that act's and Cancel's. Return is the act's where
/// `returns`, else it does nothing.
- (void)ask:(NSString *)question saying:(NSString *)said act:(NSString *)act names:(NSArray<NSString *> *)names returns:(BOOL)returns then:(void (^)(void))yes {
  NSWindow *window = self.window;
  if (!window || [window.attachedSheet.identifier isEqual:kSheet]) return;
  NSAlert *alert = [NSAlert new];
  alert.messageText = MVWord(question);
  alert.informativeText = said;
  NSButton *go = [alert addButtonWithTitle:MVWord(act)];
  go.identifier = names[0];
  if (!returns) go.keyEquivalent = @"";
  MVAlertCancel(alert, names[1]);
  alert.window.identifier = kSheet;
  [alert beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSAlertFirstButtonReturn) yes();
                }];
}

- (void)askSweep:(NSArray<NSString *> *)settings {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *one in settings) [names addObject:MVSettingWords(one)];
  NSString *said = names.count == 1 ? MVFormat(@"Changes %@, then restores it.", names) : [NSString stringWithFormat:@"%@\n%@", MVFormat(@"Changes %@ settings, each restored after.", @[MVCount(names.count)]), [names componentsJoinedByString:@", "]];
  NSArray<NSString *> *chosen = [settings copy];
  __weak MVAuditPane *weak = self;
  [self ask:@"Check the screen with settings?"
       saying:said
          act:@"Check"
        names:@[@"auditSweepCheck", @"auditSweepCancel"]
      returns:YES
         then:^{
           [weak sweep:chosen];
         }];
}

/// Some findings by name, a line each, the rest counted.
- (void)name:(NSArray<NSString *> *)found into:(NSMutableArray<NSString *> *)lines {
  for (NSUInteger i = 0; i < MIN(found.count, kNamed); i++) [lines addObject:found[i]];
  if (found.count > kNamed) [lines addObject:MVFormat(@"and %@ more", @[MVCount(found.count - kNamed)])];
}

- (void)askUpdate:(NSDictionary *)preview {
  NSArray *added = MVAuditList(preview[@"added"]), *removed = MVAuditList(preview[@"removed"]);
  NSMutableDictionary<NSString *, NSDictionary *> *byId = [NSMutableDictionary dictionary];
  for (NSDictionary *f in _issues) byId[[f[@"id"] description] ?: @""] = f;
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:[[preview[@"file"] description] ?: @"" stringByAbbreviatingWithTildeInPath]];
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (id one in added) [names addObject:byId[[one description]] ? [self nameOf:byId[[one description]]] : [one description]];
  if (names.count) [lines addObjectsFromArray:@[@"", MVFormat(@"Puts in %@:", @[MVCount(names.count)])]];
  [self name:names into:lines];
  [names removeAllObjects];
  for (NSDictionary *k in removed)
    if ([k isKindOfClass:NSDictionary.class]) [names addObject:[self nameOf:k]];
  if (names.count) [lines addObjectsFromArray:@[@"", MVFormat(@"Takes out %@, no longer found here:", @[MVCount(names.count)])]];
  [self name:names into:lines];
  if (!added.count && !removed.count) [lines addObjectsFromArray:@[@"", MVWord(@"Changes nothing: the file holds this screen as it is")]];
  __weak MVAuditPane *weak = self;
  // the file is the project's, kept in its history: Return writes nothing in it
  [self ask:@"Update the baseline file?"
       saying:[lines componentsJoinedByString:@"\n"]
          act:@"Update"
        names:@[@"auditBaselineWrite", @"auditBaselineCancel"]
      returns:NO
         then:^{
           [weak writeBaseline];
         }];
}

@end
