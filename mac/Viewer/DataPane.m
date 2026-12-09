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
    row.title = parts.lastObject;
    row.level = parts.count - 1;
    NSInteger files = [e[@"files"] integerValue];
    // a folder of nothing said 0 B, 0 files
    row.detail = !folder ? e[@"size"] : files == 0 ? MVWord(@"Empty")
                                                   : MVFormat(files == 1 ? @"%@, %@ file" : @"%@, %@ files", @[e[@"size"], @(files).stringValue]);
    row.symbol = folder ? ([open containsObject:path] ? @"folder.fill" : @"folder") : @"doc";
    row.key = [@"f:" stringByAppendingString:path];
    [rows addObject:row];
  }
  return rows;
}

/// A table's rows as a person counts them: one is a row.
static NSString *rowsOf(NSDictionary *table) {
  return MVFormat([table[@"rows"] integerValue] == 1 ? @"%@ row" : @"%@ rows", @[[table[@"rows"] stringValue] ?: @"0"]);
}

@implementation MVDataPane

@synthesize onSend = _onSend, watching = _watching, head = _head;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _open = [NSMutableSet set];
    _reveals = YES;
    // read again by itself as the screen changes, and on Refresh: what it says has the pane's width, and the lines it needs.
    // Refresh, as Views has none: an app writes its data in the background with no change on the screen, so a read asked
    // for finds what the read the screen brings does not
    _lasting = MVWord(@"Shows the app's data once it is read");
    _head = [[MVPaneHead alloc] initSaying:_lasting refresh:@"dataRead" target:self action:@selector(refresh:)];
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
    // the list takes the room the pane has: at a set height a container of a few folders filled it, and the room under
    // the buttons stood empty
    [_list.heightAnchor constraintGreaterThanOrEqualToConstant:kListHigh].active = YES;
    [_list setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    __weak MVDataPane *weak = self;
    _list.onSelect = ^(MVRow *row) {
      [weak selected:row];
    };
    // a folder chosen stands chosen, as what Pull and Push act on: a click on it again closes or opens it
    _list.onClickChosen = ^(MVRow *row) {
      if ([row.key hasPrefix:@"f:"] && weak.chosenIsFolder) [weak choose:row.key];
    };
    NSView *card;
    _text = MVReadText(@"dataPreview", @"What the file holds", &card);
    _card = card;
    [_card.heightAnchor constraintEqualToConstant:kPreviewHigh].active = YES;
    // what to choose, quiet in the card while nothing is: a blank card read as one that failed
    _hint = MVPaneNote(@"");
    _hint.alignment = NSTextAlignmentCenter;
    _hint.translatesAutoresizingMaskIntoConstraints = NO;
    [_card addSubview:_hint];
    [NSLayoutConstraint activateConstraints:@[
      [_hint.centerXAnchor constraintEqualToAnchor:_card.centerXAnchor],
      [_hint.centerYAnchor constraintEqualToAnchor:_card.centerYAnchor],
      [_hint.widthAnchor constraintLessThanOrEqualToAnchor:_card.widthAnchor
                                                  constant:-24],
    ]];
    _picture = [NSImageView new];
    _picture.imageScaling = NSImageScaleProportionallyDown;
    _picture.accessibilityLabel = MVWord(@"The picture");
    [_picture.heightAnchor constraintEqualToConstant:kPreviewHigh].active = YES;
    _picture.hidden = YES;
    _query = MVSendField(@"dataQuery", @"SELECT …", @"A query of the database chosen", self, @selector(queried:));
    // Show Real Values stands under what it reveals, the values the card and the list show
    _sectionRow = MVPaneRow(_sections);
    MVPaneFill(self, @[_head, [self containerChoice], _sectionRow, _list, _query, _card, _picture, [self realBox], [self fileButtons], [self editRow]], 8);
    [self showPart:MVDataFiles];
  }
  return self;
}

/// Push and Pull side by side at the pane's foot, Pull, its primary act, trailing; Reveal in Finder over them where the
/// container is on this Mac: three in a row would cut their words in Turkish.
- (NSView *)fileButtons {
  _reveal = MVPlaceButton(@"Reveal in Finder", @"dataReveal", self, @selector(reveal:));
  _pull = MVPlaceButton(@"Pull All Data", @"dataPull", self, @selector(pull:));
  _push = MVPlaceButton(@"Push a File…", @"dataPush", self, @selector(push:));
  // a long name is cut in its middle, its ends being what tells one file from another
  _pull.lineBreakMode = NSLineBreakByTruncatingMiddle;
  [self nameTargets];
  _fileButtons = MVPaneStack(@[_reveal, MVPaneRow(@[_push, _pull])], 8);
  return _fileButtons;
}

- (NSView *)editRow {
  _value = MVSendField(@"dataValue", @"Value", @"The value of the key chosen", self, @selector(save:));
  NSButton *save = MVPlaceButton(@"Set", @"dataSet", self, @selector(save:));
  NSButton *remove = MVPlaceButton(@"Remove…", @"dataRemove", self, @selector(remove:));
  // Set, what the field is for, trailing
  NSStackView *edit = [NSStackView stackViewWithViews:@[_value, remove, save]];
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
  // what it read may hold real values, which go with the box; what an act came to is no news to the pane shown again
  if (!watching) {
    _realBox.state = NSControlStateValueOff;
    for (NSInteger k = 0; k < 3; k++) _told[k] = nil;
    [_head clear];
  }
  MVPaneWatch(self, @"data", watching, nil);
}

- (BOOL)real {
  return _realBox.state == NSControlStateValueOn;
}

- (NSArray<MVRow *> *)rows {
  return _list.rows;
}

- (NSString *)said {
  return _head.said;
}

- (NSString *)preview {
  return _picture.hidden ? _text.string : [@"picture: " stringByAppendingString:_picture.toolTip ?: @""];
}

/// The part shown, asked of the parent again.
- (void)ask {
  MVPaneSend(self, @{@"op": @"control", @"name": @"dataRead", @"part": kParts[_part]});
}

/// Refresh: the part shown read again, with the container chosen, as the screen changing reads it.
- (void)refresh:(id)sender {
  [self ask];
}

- (void)sectionChosen:(NSButton *)sender {
  [self choosePart:sender.tag];
}

- (void)choosePart:(MVDataPart)part {
  [self showPart:part];
  if (!_told[part]) [self ask];
}

/// Shut: an app whose data the device lets no one read, as Android a build that is not debuggable. What the pane says
/// is what a person can do; its parts, the card and the buttons go, and come back for an app it reads.
- (void)shut:(BOOL)shut {
  _shut = shut;
  for (NSView *view in @[_sectionRow, _list, _card, _realBox]) view.hidden = shut;
  if (!shut) return [self showPart:_part];
  _query.hidden = _picture.hidden = _fileButtons.hidden = _editRow.hidden = _containers.hidden = YES;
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
  NSString *const hints[] = {@"Choose a file to see it here", @"Choose a key to see its value here", @"Choose a table, or write a query, to see it here"};
  _hint.stringValue = MVWord(hints[_part]);
  _hint.hidden = text.length > 0;
}

- (MVRow *)row:(NSString *)title detail:(NSString *)detail symbol:(NSString *)symbol key:(NSString *)key {
  MVRow *row = [MVRow new];
  row.title = title;
  row.detail = detail;
  row.symbol = symbol;
  row.key = key;
  return row;
}

/// The rows of the part shown, from what the parent last told of it; what it does not read, and a part with nothing in it, said.
- (void)list {
  NSDictionary *m = _told[_part];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  if (_part == MVDataFiles) [rows addObjectsFromArray:MVDataTreeRows(m[@"entries"] ?: @[], _open)];
  if (_part == MVDataPrefs) {
    for (NSDictionary *file in m[@"files"] ?: @[]) {
      [rows addObject:[MVRow headerNamed:file[@"name"]]];
      if (![file[@"prefs"] count]) [rows addObject:[self row:MVWord(@"Empty") detail:@"" symbol:@"key" key:@""]];
      for (NSDictionary *p in file[@"prefs"]) [rows addObject:[self row:p[@"key"] detail:[NSString stringWithFormat:@"%@  ·  %@", p[@"type"], p[@"value"]] symbol:@"key" key:[NSString stringWithFormat:@"p:%@\n%@", file[@"name"], p[@"key"]]]];
    }
    if (m && ![m[@"files"] count]) [rows addObject:[self row:MVWord(@"No preferences file") detail:@"" symbol:@"key" key:@""]];
    if ([m[@"unread"] count]) [rows addObject:[MVRow headerNamed:MVWord(@"Not read")]];
    for (NSString *line in m[@"unread"] ?: @[]) [rows addObject:[self row:line detail:@"" symbol:@"lock" key:@""]];
  }
  if (_part == MVDataSql) {
    for (NSDictionary *db in m[@"databases"] ?: @[]) {
      // its file's name: a simulator's path, Library/Caches/<the app's id>/Cache.db, was cut off at the Inspector's width
      NSString *name = [db[@"path"] lastPathComponent];
      MVRow *named = [MVRow headerNamed:[db[@"system"] boolValue] ? MVFormat(@"%@, kept by the system", @[name]) : name];
      named.help = db[@"path"];
      [rows addObject:named];
      for (NSDictionary *t in db[@"tables"]) [rows addObject:[self row:t[@"name"] detail:rowsOf(t) symbol:@"tablecells" key:[NSString stringWithFormat:@"t:%@\n%@", db[@"path"], t[@"name"]]]];
    }
    if (m && ![m[@"databases"] count]) [rows addObject:[self row:MVWord(@"No SQLite database") detail:@"" symbol:@"tablecells" key:@""]];
  }
  _listing = YES;
  _list.rows = rows;
  [_list selectKey:_chosen];
  _listing = NO;
}

- (BOOL)chosenIsFolder {
  return [_chosen hasPrefix:@"f:"] && [self isFolder:[_chosen substringFromIndex:2]];
}

/// A row a person chose; none is what the list chose as it was drawn anew, or a line that only says something. None
/// chosen by a person leaves Pull and Push to the whole data. A folder opens and closes as it is clicked: arrow keys
/// only move through the tree.
- (void)selected:(nullable MVRow *)row {
  if (_listing) return;
  if (!row) {
    _chosen = nil;
    return [self nameTargets];
  }
  if (row.header || !row.key.length) return;
  // told by the list, not by the app's event: a key handed to the window itself, as a test sends one, is no event of it
  BOOL keys = _list.choosingByKey;
  if (keys && [row.key hasPrefix:@"f:"] && [self isFolder:[row.key substringFromIndex:2]]) {
    _chosen = row.key;
    return [self nameTargets];
  }
  [self choose:row.key];
}

- (BOOL)isFolder:(NSString *)path {
  for (NSDictionary *e in _told[MVDataFiles][@"entries"])
    if ([e[@"path"] isEqual:path] && [e[@"folder"] boolValue]) return YES;
  return NO;
}

- (void)nameTargets {
  NSString *path = [_chosen hasPrefix:@"f:"] ? [_chosen substringFromIndex:2] : nil;
  NSString *folder = self.chosenFolder;
  _pull.title = path.length ? MVFormat(@"Pull “%@”", @[path.lastPathComponent]) : MVWord(@"Pull All Data");
  _pull.toolTip = path.length ? MVFormat(@"Copies %@ to a new folder on the Desktop", @[path]) : MVWord(@"Copies all the app's data to a new folder on the Desktop");
  _push.toolTip = folder.length ? MVFormat(@"Puts a file of this Mac in %@", @[folder]) : MVWord(@"Puts a file of this Mac in the top folder of the app's data");
}

- (void)choose:(NSString *)key {
  NSString *what = key.length > 2 ? [key substringFromIndex:2] : @"";
  _chosen = key;
  [self nameTargets];
  if ([key hasPrefix:@"f:"]) {
    if (![self isFolder:what]) return MVPaneSend(self, @{@"op": @"control", @"name": @"dataOpen", @"path": what});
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
  // a read a person waits for begins: why the last one failed is no longer news
  if ([m[@"line"] isKindOfClass:NSString.class]) {
    [_head clearTone:MVAnswerFailed];
    return [_head say:MVSentence(m[@"line"])];
  }
  // the app as a person knows it: its id where the device gives no name
  NSString *app = [m[@"appName"] isKindOfClass:NSString.class] ? m[@"appName"] : m[@"app"] ?
                                                                                           : @"";
  if ([m[@"part"] isEqual:@"closed"]) {
    for (NSInteger k = 0; k < 3; k++) _told[k] = nil;
    [_open removeAllObjects];
    _chosen = nil;
    _app = m[@"app"];
    // said whole in the window's own words, in the band: the parent's refusal, run through the table, came out half translated
    _lasting = MVFormat(@"The data of %@", @[app]);
    [_head say:_lasting];
    [_head tell:MVFormat(@"%@'s data opens only from a debuggable build. Install a debuggable build of yours to see its files, preferences and databases here.", @[app]) what:@"" tone:MVAnswerCaution];
    return [self shut:YES];
  }
  for (NSInteger i = 0; i < 3; i++)
    if ([m[@"part"] isEqual:kParts[i]]) {
      // another app's data: what was told of the one before goes
      BOOL moved = ![m[@"app"] isEqual:_app];
      if (moved) {
        for (NSInteger k = 0; k < 3; k++) _told[k] = nil;
        [_open removeAllObjects];
        _chosen = nil;
        _app = m[@"app"];
      }
      // another app's, or one read at last: what was said of the one before, or why it was not read, goes
      if (moved || _shut) [_head clear];
      [_head clearTone:MVAnswerFailed];
      _told[i] = m;
      if (_shut) [self shut:NO];
      [self showContainers:m];
      // the part shown was the app before's: drawn empty, and asked for again of this one
      if (moved && i != _part) {
        [self showPart:_part];
        [self ask];
      }
      NSInteger hidden = [m[@"hidden"] integerValue], more = [m[@"more"] integerValue];
      _lasting = hidden > 0 ? MVFormat(hidden == 1 ? @"The data of %@: %@ value hidden as a secret" : @"The data of %@: %@ values hidden as secrets", @[app, @(hidden).stringValue])
                 : more > 0 ? MVFormat(more == 1 ? @"The data of %@: %@ more file not listed" : @"The data of %@: %@ more files not listed", @[app, @(more).stringValue])
                            : MVFormat(@"The data of %@", @[app]);
      [_head say:_lasting];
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
  // what an act came to, or why not, in the parent's words, in the band: the head says whose data it is again
  if ([m[@"text"] isKindOfClass:NSString.class]) {
    [_head say:_lasting];
    [_head show:m];
  }
}

- (void)showOpened:(NSDictionary *)m {
  if ([m[@"picture"] isKindOfClass:NSString.class]) {
    _picture.image = MVPictureFitting(m[@"picture"], NSMakeSize(MVInspectorWidth, kPreviewHigh), NULL);
    _picture.toolTip = m[@"opened"];
    _picture.hidden = NO;
    _card.hidden = YES;
    return;
  }
  NSMutableString *text = [NSMutableString stringWithFormat:@"%@  ·  %@\n\n", m[@"opened"], m[@"size"]];
  for (NSDictionary *t in m[@"tables"] ?: @[]) [text appendFormat:@"%@  ·  %@\n", t[@"name"], rowsOf(t)];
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

@end
