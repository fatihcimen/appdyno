// What a person does in the Data pane: real values shown, a query asked, a key set or removed past a question, and a
// file pulled to the Desktop, pushed in, or its container shown in Finder, each by the name the parent takes it by.
#import "DataPane.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

@implementation MVDataPane (Acts)

- (void)realChosen:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataReal", @"on": @(self.real)});
  // what shows is read again as the person now asked for it, and what was read before of the other parts goes
  for (NSInteger k = 0; k < 3; k++)
    if (k != self.part) _told[k] = nil;
  NSString *chosen = _chosen;
  [self ask];
  // a folder chosen is left as it is: choosing it again would close it
  if (chosen && ![chosen hasPrefix:@"p:"] && !self.chosenIsFolder) [self choose:chosen];
}

- (void)showReal:(BOOL)on {
  _realBox.state = on ? NSControlStateValueOn : NSControlStateValueOff;
  [self realChosen:_realBox];
}

/// The database a query goes to: the one whose table is chosen, else the only one.
- (nullable NSString *)chosenDatabase {
  if ([_chosen hasPrefix:@"t:"]) return [[_chosen substringFromIndex:2] componentsSeparatedByString:@"\n"].firstObject;
  NSArray *all = _told[MVDataSql][@"databases"];
  return all.count == 1 ? all.firstObject[@"path"] : nil;
}

- (void)query:(NSString *)text {
  NSString *db = self.chosenDatabase;
  if (!db) {
    _state.stringValue = MVWord(@"Choose a table of the database to ask");
    return;
  }
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataQuery", @"path": db, @"query": text});
}

- (void)queried:(id)sender {
  if (_query.stringValue.length) [self query:_query.stringValue];
}

/// The file and key chosen, as the parent names them.
- (nullable NSArray<NSString *> *)chosenKey {
  return [_chosen hasPrefix:@"p:"] ? [[_chosen substringFromIndex:2] componentsSeparatedByString:@"\n"] : nil;
}

- (void)setChosen:(nullable NSString *)value {
  NSArray<NSString *> *key = self.chosenKey;
  if (!key) return;
  NSMutableDictionary *m = [@{@"op": @"control", @"name": @"dataSet", @"app": _app ?: @"", @"file": key.firstObject, @"key": key.lastObject} mutableCopy];
  if (value) m[@"value"] = value;
  MVPaneSend(self, m);
}

- (void)save:(id)sender {
  [self setChosen:_value.stringValue];
}

/// A question as a sheet on the window, never modal over the whole app; `then` once the person says yes.
- (void)ask:(NSString *)question about:(NSString *)lost yes:(NSString *)yes named:(NSString *)name then:(void (^)(void))then {
  if (!self.window) return;
  NSAlert *alert = [NSAlert new];
  alert.messageText = question;
  alert.informativeText = MVWord(lost);
  alert.alertStyle = NSAlertStyleWarning;
  NSButton *button = [alert addButtonWithTitle:MVWord(yes)];
  button.hasDestructiveAction = YES;
  button.identifier = [name stringByAppendingString:@"Confirm"];
  [alert addButtonWithTitle:MVWord(@"Cancel")].identifier = [name stringByAppendingString:@"Cancel"];
  [alert beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSAlertFirstButtonReturn) then();
                }];
}

- (void)remove:(id)sender {
  NSArray<NSString *> *key = self.chosenKey;
  if (!key) return;
  [self ask:MVFormat(@"Remove %@?", @[key.lastObject])
      about:@"The app's value for it is lost, and appdyno does not put it back."
        yes:@"Remove"
      named:@"dataRemove"
       then:^{
         [self setChosen:nil];
       }];
}

/// The folder a pushed file goes in: the one chosen, or the one the file chosen stands in; none, the top.
- (NSString *)chosenFolder {
  if (![_chosen hasPrefix:@"f:"]) return @"";
  NSString *path = [_chosen substringFromIndex:2];
  for (NSDictionary *e in _told[MVDataFiles][@"entries"])
    if ([e[@"path"] isEqual:path] && [e[@"folder"] boolValue]) return path;
  return path.stringByDeletingLastPathComponent;
}

- (void)reveal:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataReveal"});
}

- (void)pull:(id)sender {
  NSMutableDictionary *m = [@{@"op": @"control", @"name": @"dataPull"} mutableCopy];
  if ([_chosen hasPrefix:@"f:"]) m[@"path"] = [_chosen substringFromIndex:2];
  MVPaneSend(self, m);
}

- (void)pushFile:(NSString *)file {
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataPush", @"app": _app ?: @"", @"file": file, @"folder": self.chosenFolder});
}

/// A file a person picks, asked first where it would take the place of one the app has.
- (void)push:(id)sender {
  if (!self.window) return;
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.canChooseDirectories = NO;
  panel.allowsMultipleSelection = NO;
  [panel beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK && panel.URL) [self pushPicked:panel.URL.path];
                }];
}

- (void)pushPicked:(NSString *)file {
  NSString *folder = self.chosenFolder;
  NSString *to = folder.length ? [folder stringByAppendingPathComponent:file.lastPathComponent] : file.lastPathComponent;
  BOOL there = NO;
  for (NSDictionary *e in _told[MVDataFiles][@"entries"]) there = there || [e[@"path"] isEqual:to];
  if (!there) return [self pushFile:file];
  [self ask:MVFormat(@"Replace %@?", @[to])
      about:@"The app's own file of that name is lost for good."
        yes:@"Replace"
      named:@"dataReplace"
       then:^{
         [self pushFile:file];
       }];
}

/// The app's own container and each of its App Groups, where it is in any: a group's data is the app's too.
- (NSPopUpButton *)containerChoice {
  _containers = [NSPopUpButton new];
  _containers.identifier = @"dataContainer";
  _containers.accessibilityLabel = MVWord(@"Container");
  _containers.target = self;
  _containers.action = @selector(containerChosen:);
  _containers.hidden = YES;
  return _containers;
}

- (void)showContainers:(NSDictionary *)m {
  NSArray *groups = [m[@"groups"] isKindOfClass:NSArray.class] ? m[@"groups"] : @[];
  _containers.hidden = !groups.count;
  [_containers removeAllItems];
  [_containers addItemWithTitle:MVWord(@"The app's own data")];
  _containers.lastItem.representedObject = @"";
  for (NSString *group in groups) {
    [_containers addItemWithTitle:MVFormat(@"App Group %@", @[group])];
    _containers.lastItem.representedObject = group;
  }
  [_containers selectItemAtIndex:MAX(0, [_containers indexOfItemWithRepresentedObject:m[@"app"]])];
}

- (void)containerChosen:(NSPopUpButton *)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataRead", @"part": @[@"files", @"prefs", @"sql"][self.part], @"group": sender.selectedItem.representedObject ?: @""});
}

@end
