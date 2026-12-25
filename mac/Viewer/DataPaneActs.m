// What a person does in the Data pane: the part shown filtered, a folder opened, real values shown, a query asked and its
// rows copied as CSV, a key set or removed past a question, and a file pulled to the Desktop, pushed in, or its
// container shown in Finder, each by the name the parent takes it by.
#import "DataPane.h"
#import "Place.h"
#import "Updates.h"
#import "Window.h"
#import "Words.h"

@implementation MVDataPane (Acts)

- (NSView *)editRow {
  _value = MVSendField(@"dataValue", @"Value", @"The value of the key chosen", self, @selector(save:));
  NSButton *save = MVPlaceButton(@"Set", @"dataSet", self, @selector(save:));
  NSButton *remove = MVPlaceButton(@"Remove…", @"dataRemove", self, @selector(remove:));
  // Set, what the field is for, trailing
  NSStackView *edit = [NSStackView stackViewWithViews:@[_value, remove, save]];
  edit.spacing = 8;
  // the parent quits the app to write its preferences, which it would write over: said before a person sets one
  _writes = MVPaneNote(@"");
  _writes.identifier = @"dataWrites";
  _editRow = MVPaneStack(@[edit, _writes], 4);
  return _editRow;
}

- (NSView *)gridPart {
  _grid = [MVDataGrid new];
  _grid.accessibilityLabel = MVWord(@"The rows of the table");
  _gridNote = MVPaneNote(@"");
  NSButton *copy = MVPlaceButton(@"Copy as CSV", @"dataCopyCSV", self, @selector(copyCSV:));
  _gridPart = MVPaneStack(@[MVCardInset(_grid, 2, 2), MVPaneFoot(@[_gridNote], @[copy])], 6);
  _gridPart.hidden = YES;
  return _gridPart;
}

- (void)copyCSV:(NSButton *)sender {
  MVCopyText(_grid.csv, MVPlaceBoard());
  MVSayCopied(sender);
}

- (void)searched:(id)sender {
  _tree.filter = _search.stringValue;
  [self showFound];
}

/// The part's rows, or why none stands: the search keeps none, or nothing of the part is read, and then what works on it
/// goes too, and comes back with it.
- (void)showFound {
  BOOL told = _told[self.part] != nil;
  NSString *sought = _search.stringValue;
  BOOL lost = told && sought.length && !_tree.shown;
  _room.hidden = told && !lost;
  _tree.hidden = !_room.hidden;
  _sections.hidden = _shut;
  _search.hidden = _realBox.hidden = !told;
  if (_shut) _containers.hidden = YES;
  if (!told)
    for (NSView *view in @[_query, _card, _picture, _gridPart, _fileButtons, _editRow]) view.hidden = YES;
  if (!lost) return;
  _none.waits = NO;
  [_none mark:@"magnifyingglass" color:MVQuietColor()];
  [_none say:MVFormat(@"No match for “%@”", @[sought]) words:@""];
}

- (void)openRow:(nullable id)sender {
  NSOutlineView *view = _tree.outlineView;
  NSInteger at = view.clickedRow >= 0 ? view.clickedRow : view.selectedRow;
  id row = at >= 0 ? [view itemAtRow:at] : nil;
  if (![view isExpandable:row]) return;
  if ([view isItemExpanded:row]) [view collapseItem:row];
  else [view expandItem:row];
}

- (void)realChosen:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataReal", @"on": @(self.real)});
  // what shows is read again as the person now asked for it, and what was read before of the other parts goes
  for (NSInteger k = 0; k < 3; k++)
    if (k != self.part) _told[k] = nil;
  NSString *chosen = _chosen;
  [self ask];
  // a file or a table chosen is read again as it now reads
  if ([chosen hasPrefix:@"t:"] || ([chosen hasPrefix:@"f:"] && !self.chosenIsFolder)) [self choose:chosen];
}

- (void)showReal:(BOOL)on {
  _realBox.state = on ? NSControlStateValueOn : NSControlStateValueOff;
  [self realChosen:_realBox];
}

/// The database a query goes to: the one chosen or whose table is, else the only one.
- (nullable NSString *)chosenDatabase {
  if ([_chosen hasPrefix:@"d:"]) return [_chosen substringFromIndex:2];
  if ([_chosen hasPrefix:@"t:"]) return [[_chosen substringFromIndex:2] componentsSeparatedByString:@"\n"].firstObject;
  NSArray *all = _told[MVDataSql][@"databases"];
  return all.count == 1 ? all.firstObject[@"path"] : nil;
}

- (void)query:(NSString *)text {
  NSString *db = self.chosenDatabase;
  // what to do first, in the band; asked, its answer shows in the card
  if (!db) return [_head tell:MVWord(@"Choose a table of the database to ask") what:@"" tone:MVAnswerCaution];
  [_head clear];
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
  MVAlertCancel(alert, [name stringByAppendingString:@"Cancel"]);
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
  return [self isFolder:path] ? path : path.stringByDeletingLastPathComponent;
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
  // a group's long name gives way to the Inspector's width, cut in its middle, its ends being what tells one from another,
  // and whole under the pointer and in the menu: in Turkish, "Uygulama Grubu" and a name of 41 letters held the Inspector
  // at 459 points
  _containers.lineBreakMode = NSLineBreakByTruncatingMiddle;
  [_containers setContentCompressionResistancePriority:NSLayoutPriorityFittingSizeCompression - 1 forOrientation:NSLayoutConstraintOrientationHorizontal];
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
  _containers.toolTip = _containers.titleOfSelectedItem;
}

- (void)containerChosen:(NSPopUpButton *)sender {
  sender.toolTip = sender.titleOfSelectedItem;
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataRead", @"part": @[@"files", @"prefs", @"sql"][self.part], @"group": sender.selectedItem.representedObject ?: @""});
}

@end
