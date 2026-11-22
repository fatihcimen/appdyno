// The Data pane: the files, preferences and databases of the app the parent shows, read as `transfer_files` reads them,
// each part asked for as it is first chosen. A file chosen is shown, a picture as itself and text as it is, a table or a
// query by its first rows; a preference is set or removed as the person's own, which stays. Values that look like
// secrets are hidden until the person asks for real ones, as Copy as cURL with Real Values has it.
#import "DataPane.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const CGFloat kListHigh = 200, kPreviewHigh = 170;
static NSString *const kParts[] = {@"files", @"prefs", @"sql"};

NSArray<MVRow *> *MVDataTreeRows(NSArray<NSDictionary *> *entries, NSSet<NSString *> *open) {
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (NSDictionary *e in entries) {
    NSString *path = e[@"path"];
    NSArray<NSString *> *parts = [path componentsSeparatedByString:@"/"];
    BOOL shown = YES;
    for (NSUInteger i = 1; i < parts.count && shown; i++) shown = [open containsObject:[[parts subarrayWithRange:NSMakeRange(0, i)] componentsJoinedByString:@"/"]];
    if (!shown) continue;
    BOOL folder = [e[@"folder"] boolValue];
    MVRow *row = [MVRow new];
    row.title = [[@"" stringByPaddingToLength:(parts.count - 1) * 2 withString:@" " startingAtIndex:0] stringByAppendingString:parts.lastObject];
    row.detail = folder ? MVFormat(@"%@, %@ files", @[e[@"size"], [e[@"files"] stringValue]]) : e[@"size"];
    row.symbol = folder ? ([open containsObject:path] ? @"folder.fill" : @"folder") : @"doc";
    row.key = [@"f:" stringByAppendingString:path];
    [rows addObject:row];
  }
  return rows;
}

@implementation MVDataPane {
  NSTextField *_state;
  NSArray<MVAccentButton *> *_sections;
  MVList *_list;
  NSTextView *_text;
  NSView *_card, *_fileButtons, *_editRow;
  NSImageView *_picture;
  NSTextField *_value, *_query;
  NSButton *_reveal, *_realBox;
  NSDictionary *_told[3];
  NSMutableSet<NSString *> *_open;
  NSString *_chosen;
}

@synthesize onSend = _onSend, watching = _watching;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _open = [NSMutableSet set];
    _reveals = YES;
    _state = MVPaneNote(@"Shows the app's data once it is read");
    _state.maximumNumberOfLines = 2;
    MVHoldContent(_state);
    [_state setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSButton *again = MVPlaceButton(@"Read Again", @"dataRead", self, @selector(again:));
    NSStackView *head = [NSStackView stackViewWithViews:@[_state, again]];
    head.spacing = 8;
    _state.preferredMaxLayoutWidth -= again.fittingSize.width + head.spacing;
    NSMutableArray *sections = [NSMutableArray array];
    NSString *titles[] = {@"Files", @"Preferences", @"Databases"};
    for (NSInteger i = 0; i < 3; i++) {
      MVAccentButton *section = (MVAccentButton *)MVPlaceButton(titles[i], [@"dataShow_" stringByAppendingString:kParts[i]], self, @selector(sectionChosen:));
      section.tag = i;
      [sections addObject:section];
    }
    _sections = sections;
    _list = [MVList new];
    _list.accessibilityLabel = MVWord(@"The app's data");
    [_list.heightAnchor constraintEqualToConstant:kListHigh].active = YES;
    __weak MVDataPane *weak = self;
    _list.onSelect = ^(MVRow *row) {
      [weak selected:row];
    };
    NSView *card;
    _text = MVReadText(@"dataPreview", @"What the file holds", &card);
    _card = card;
    [_card.heightAnchor constraintEqualToConstant:kPreviewHigh].active = YES;
    _picture = [NSImageView new];
    _picture.imageScaling = NSImageScaleProportionallyDown;
    _picture.accessibilityLabel = MVWord(@"The picture");
    [_picture.heightAnchor constraintEqualToConstant:kPreviewHigh].active = YES;
    _picture.hidden = YES;
    _query = MVSendField(@"dataQuery", @"SELECT …", @"A query of the database chosen", self, @selector(queried:));
    MVPaneFill(self, @[head, MVPaneRow(_sections), _list, _query, _card, _picture, [self fileButtons], [self editRow], [self realBox]], 8);
    [self showPart:MVDataFiles];
  }
  return self;
}

/// Pull and Push side by side, and Reveal in Finder under them where the container is on this Mac: three in a row
/// would cut their words in Turkish.
- (NSView *)fileButtons {
  _reveal = MVPlaceButton(@"Reveal in Finder", @"dataReveal", self, @selector(reveal:));
  NSButton *pull = MVPlaceButton(@"Pull to Desktop", @"dataPull", self, @selector(pull:));
  pull.toolTip = MVWord(@"Copies the file or folder chosen, or all the app's data, to a new folder on the Desktop");
  NSButton *push = MVPlaceButton(@"Push a File…", @"dataPush", self, @selector(push:));
  push.toolTip = MVWord(@"Puts a file of this Mac in the folder chosen");
  _fileButtons = MVPaneStack(@[MVPaneRow(@[pull, push]), _reveal], 8);
  return _fileButtons;
}

- (NSView *)editRow {
  _value = MVSendField(@"dataValue", @"Value", @"The value of the key chosen", self, @selector(save:));
  NSButton *save = MVPlaceButton(@"Set", @"dataSet", self, @selector(save:));
  NSButton *remove = MVPlaceButton(@"Remove…", @"dataRemove", self, @selector(remove:));
  NSStackView *edit = [NSStackView stackViewWithViews:@[_value, save, remove]];
  edit.spacing = 8;
  _editRow = edit;
  return edit;
}

- (NSView *)realBox {
  _realBox = [NSButton checkboxWithTitle:MVWord(@"Show Real Values") target:self action:@selector(realChosen:)];
  _realBox.identifier = @"dataReal";
  _realBox.toolTip = MVWord(@"Shows the values hidden as secrets, in this window alone, until the pane hides");
  return _realBox;
}

- (void)setWatching:(BOOL)watching {
  if (watching == _watching) return;
  _watching = watching;
  // the parent lets real values go as the pane hides
  if (!watching) _realBox.state = NSControlStateValueOff;
  MVPaneWatch(self, @"data", watching, nil);
}

- (BOOL)real {
  return _realBox.state == NSControlStateValueOn;
}

- (NSArray<MVRow *> *)rows {
  return _list.rows;
}

- (NSString *)said {
  return _state.stringValue;
}

- (NSString *)preview {
  return _picture.hidden ? _text.string : [@"picture: " stringByAppendingString:_picture.toolTip ?: @""];
}

- (void)again:(id)sender {
  [self ask];
}

/// The part shown, asked of the parent again.
- (void)ask {
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataRead", @"part": kParts[_part]});
}

- (void)sectionChosen:(NSButton *)sender {
  [self choosePart:sender.tag];
}

- (void)choosePart:(MVDataPart)part {
  [self showPart:part];
  if (!_told[part]) [self ask];
}

- (void)showPart:(MVDataPart)part {
  _part = part;
  for (MVAccentButton *section in _sections) {
    BOOL chosen = section.tag == part;
    section.hue = chosen ? MVAccent() : nil;
    section.accessibilityValue = chosen ? MVWord(@"selected") : nil;
  }
  _fileButtons.hidden = part != MVDataFiles;
  _reveal.hidden = ![_told[MVDataFiles][@"reveal"] boolValue];
  _query.hidden = part != MVDataSql;
  _editRow.hidden = YES;
  _chosen = nil;
  [self showText:@""];
  [self list];
}

- (void)showText:(NSString *)text {
  _picture.hidden = YES;
  _card.hidden = NO;
  _text.string = text;
}

- (MVRow *)row:(NSString *)title detail:(NSString *)detail symbol:(NSString *)symbol key:(NSString *)key {
  MVRow *row = [MVRow new];
  row.title = title;
  row.detail = detail;
  row.symbol = symbol;
  row.key = key;
  return row;
}

/// The rows of the part shown, from what the parent last told of it.
- (void)list {
  NSDictionary *m = _told[_part];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  if (_part == MVDataFiles) [rows addObjectsFromArray:MVDataTreeRows(m[@"entries"] ?: @[], _open)];
  if (_part == MVDataPrefs)
    for (NSDictionary *file in m[@"files"] ?: @[]) {
      [rows addObject:[MVRow headerNamed:file[@"name"]]];
      for (NSDictionary *p in file[@"prefs"]) [rows addObject:[self row:p[@"key"] detail:[NSString stringWithFormat:@"%@  ·  %@", p[@"type"], p[@"value"]] symbol:@"key" key:[NSString stringWithFormat:@"p:%@\n%@", file[@"name"], p[@"key"]]]];
    }
  if (_part == MVDataSql)
    for (NSDictionary *db in m[@"databases"] ?: @[]) {
      [rows addObject:[MVRow headerNamed:db[@"path"]]];
      for (NSDictionary *t in db[@"tables"]) [rows addObject:[self row:t[@"name"] detail:MVFormat(@"%@ rows", @[[t[@"rows"] stringValue]]) symbol:@"tablecells" key:[NSString stringWithFormat:@"t:%@\n%@", db[@"path"], t[@"name"]]]];
    }
  NSString *chosen = _chosen;
  _list.rows = rows;
  [_list selectKey:chosen];
}

/// A row a person chose: the one the list chooses again as it is drawn anew is the one chosen already, and does nothing.
- (void)selected:(nullable MVRow *)row {
  if (row && !row.header && ![row.key isEqual:_chosen]) [self choose:row.key];
}

- (void)choose:(NSString *)key {
  NSString *what = key.length > 2 ? [key substringFromIndex:2] : @"";
  _chosen = key;
  if ([key hasPrefix:@"f:"]) {
    BOOL folder = NO;
    for (NSDictionary *e in _told[MVDataFiles][@"entries"]) folder = folder || ([e[@"path"] isEqual:what] && [e[@"folder"] boolValue]);
    if (!folder) return MVPaneSend(self, @{@"op": @"control", @"name": @"dataOpen", @"path": what});
    if ([_open containsObject:what]) [_open removeObject:what];
    else [_open addObject:what];
    return [self list];
  }
  NSArray<NSString *> *parts = [what componentsSeparatedByString:@"\n"];
  if ([key hasPrefix:@"t:"]) return MVPaneSend(self, @{@"op": @"control", @"name": @"dataTable", @"path": parts.firstObject, @"table": parts.lastObject});
  _editRow.hidden = NO;
  for (NSDictionary *file in _told[MVDataPrefs][@"files"])
    for (NSDictionary *p in file[@"prefs"])
      if ([file[@"name"] isEqual:parts.firstObject] && [p[@"key"] isEqual:parts.lastObject]) {
        _value.stringValue = p[@"value"];
        [self showText:[NSString stringWithFormat:@"%@  ·  %@\n\n%@", p[@"key"], p[@"type"], p[@"value"]]];
      }
}

/// The parent's `answer`: a line of progress, a part read, a file opened, rows, what was done, or why not.
- (void)show:(NSDictionary *)m {
  if ([m[@"line"] isKindOfClass:NSString.class]) {
    _state.stringValue = MVSentence(m[@"line"]);
    return;
  }
  for (NSInteger i = 0; i < 3; i++)
    if ([m[@"part"] isEqual:kParts[i]]) {
      _told[i] = m;
      NSInteger hidden = [m[@"hidden"] integerValue], more = [m[@"more"] integerValue];
      _state.stringValue = hidden > 0 ? MVFormat(@"The data of %@: %@ values hidden as secrets", @[m[@"app"] ?: @"", @(hidden).stringValue])
                           : more > 0 ? MVFormat(@"The data of %@: %@ more files not listed", @[m[@"app"] ?: @"", @(more).stringValue])
                                      : MVFormat(@"The data of %@", @[m[@"app"] ?: @""]);
      if (i == _part) [self showPart:i];
      return;
    }
  if (m[@"opened"]) return [self showOpened:m];
  if (m[@"table"]) return [self showTable:m];
  if ([m[@"reveal"] isKindOfClass:NSString.class]) {
    _revealed = m[@"reveal"];
    if (_reveals) [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:_revealed]]];
    return;
  }
  // what an act came to, or why not, in the parent's words
  if ([m[@"text"] isKindOfClass:NSString.class]) _state.stringValue = MVSentence(m[@"text"]);
}

- (void)showOpened:(NSDictionary *)m {
  if ([m[@"picture"] isKindOfClass:NSString.class]) {
    _picture.image = [[NSImage alloc] initWithContentsOfFile:m[@"picture"]];
    _picture.toolTip = m[@"opened"];
    _picture.hidden = NO;
    _card.hidden = YES;
    return;
  }
  NSMutableString *text = [NSMutableString stringWithFormat:@"%@  ·  %@\n\n", m[@"opened"], m[@"size"]];
  for (NSDictionary *t in m[@"tables"] ?: @[]) [text appendFormat:@"%@  ·  %@\n", t[@"name"], MVFormat(@"%@ rows", @[[t[@"rows"] stringValue]])];
  if ([m[@"none"] isKindOfClass:NSString.class]) [text appendString:MVSentence(m[@"none"])];
  if ([m[@"text"] isKindOfClass:NSString.class]) [text appendString:m[@"text"]];
  if ([m[@"cut"] boolValue]) [text appendFormat:@"\n\n%@", MVWord(@"Only the start of the file is shown")];
  [self showText:text];
}

- (void)showTable:(NSDictionary *)m {
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:[m[@"columns"] componentsJoinedByString:@"\t"]];
  for (NSArray *row in m[@"rows"]) [lines addObject:[row componentsJoinedByString:@"\t"]];
  if ([m[@"more"] boolValue]) [lines addObject:MVWord(@"Only the first rows are shown")];
  [self showText:[lines componentsJoinedByString:@"\n"]];
}

- (void)realChosen:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataReal", @"on": @(self.real)});
  // what shows is read again as the person now asked for it
  NSString *chosen = _chosen;
  [self ask];
  if (chosen && ![chosen hasPrefix:@"p:"]) [self choose:chosen];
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
  NSMutableDictionary *m = [@{@"op": @"control", @"name": @"dataSet", @"file": key.firstObject, @"key": key.lastObject} mutableCopy];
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
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataPush", @"file": file, @"folder": self.chosenFolder});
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

@end
