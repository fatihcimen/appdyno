// What the Accessibility pane asks a person before it changes anything: a check with settings changes the device's
// settings until each is restored, and Update Baseline writes a file a project keeps. Each says what it will do first,
// by name, and does nothing until the person agrees.
#import "AuditPane.h"
#import "Words.h"

/// The findings a question names, at most: the rest are counted.
static const NSUInteger kNamed = 6;
/// The sheet's own, so that a second ask waits for the first.
static NSString *const kSheet = @"auditAsk";

@implementation MVAuditPane (Asks)

/// A question on the pane's window, with its buttons by name, first the one Return chooses; `yes` runs on the first, or
/// on `yesAt` where Cancel comes first.
- (void)ask:(NSString *)question saying:(NSString *)said buttons:(NSArray<NSArray<NSString *> *> *)buttons yesAt:(NSModalResponse)yesAt then:(void (^)(void))yes {
  NSWindow *window = self.window;
  if (!window || [window.attachedSheet.identifier isEqual:kSheet]) return;
  NSAlert *alert = [NSAlert new];
  alert.messageText = MVWord(question);
  alert.informativeText = said;
  for (NSArray<NSString *> *button in buttons) {
    NSButton *made = [alert addButtonWithTitle:MVWord(button[0])];
    made.identifier = button[1];
    // Cancel answers Escape wherever it stands, and Return where it stands first
    if ([button[0] isEqual:@"Cancel"]) made.keyEquivalent = buttons.firstObject == button ? @"\r" : @"\033";
  }
  alert.window.identifier = kSheet;
  [alert beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == yesAt) yes();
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
      buttons:@[@[@"Check", @"auditSweepCheck"], @[@"Cancel", @"auditSweepCancel"]]
        yesAt:NSAlertFirstButtonReturn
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
  // the file is the project's, kept in its history: Return leaves it as it is
  [self ask:@"Update the baseline file?"
       saying:[lines componentsJoinedByString:@"\n"]
      buttons:@[@[@"Cancel", @"auditBaselineCancel"], @[@"Update", @"auditBaselineWrite"]]
        yesAt:NSAlertSecondButtonReturn
         then:^{
           [weak writeBaseline];
         }];
}

@end
