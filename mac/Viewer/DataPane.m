// The Data pane: the files, preferences and databases of the app the parent shows, read as `transfer_files` reads them,
// each part asked for as it is first chosen, in an outline a person opens, chooses in and filters. A file chosen is
// shown, a picture as itself and text as it is, a table or a query by its first rows under their columns; a preference
// is set or removed as the person's own, which stays. Values that look like
// secrets are hidden until the person asks for real ones, as Copy as cURL with Real Values has it.
#import "DataPane.h"
#import "Choices.h"
#import "LogText.h"
#import "Place.h"
#import "RowCopy.h"
#import "Window.h"
#import "Words.h"

/// The files' room as the pane first shows, and the preview's under them. A short window takes the list's first and then
/// the preview's, down to three of the outline's rows and the preview's first line, or the grid's head and first row,
/// where the window is held, the rest of each scrolling: held at these heights, a window showing a table's rows was 716
/// points tall at its least.
static const CGFloat kListHigh = 164, kPreviewHigh = 170, kNoteInset = 24, kLeastRows = 3;
/// The room the outline's inset style leaves over its first row.
static const CGFloat kOverRows = 10;
static NSString *const kParts[] = {@"files", @"prefs", @"sql"};

/// `view`'s height, held by `relation` to `high` until a short window takes it, the one of lower `priority` first.
static void giving(NSView *view, NSLayoutRelation relation, CGFloat high, NSLayoutPriority priority) {
  NSLayoutConstraint *kept = [NSLayoutConstraint constraintWithItem:view attribute:NSLayoutAttributeHeight relatedBy:relation toItem:nil attribute:NSLayoutAttributeNotAnAttribute multiplier:1 constant:high];
  kept.priority = priority;
  kept.active = YES;
}

/// The least `view` keeps, which holds the window: set as the text's size is.
static NSLayoutConstraint *floorOf(NSView *view) {
  NSLayoutConstraint *floor = [view.heightAnchor constraintGreaterThanOrEqualToConstant:0];
  floor.active = YES;
  return floor;
}

@implementation MVDataPane

@synthesize onSend = _onSend, watching = _watching, head = _head;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _opened = [NSMutableSet set];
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
    [self makeTree];
    NSView *card;
    _text = MVReadText(@"dataPreview", @"What the file holds", &card);
    _card = card;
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
    // the preview's room, never the picture's own size, 1206 by 2622 for a phone's screen: it held the Inspector at its
    // widest, and a short window at the preview's full height. Under a fitting size's own priority, which it held too
    [_picture setContentCompressionResistancePriority:NSLayoutPriorityFittingSizeCompression - 1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_picture setContentCompressionResistancePriority:NSLayoutPriorityFittingSizeCompression - 1 forOrientation:NSLayoutConstraintOrientationVertical];
    _picture.hidden = YES;
    _query = MVSendField(@"dataQuery", @"SELECT …", @"A query of the database chosen", self, @selector(queried:));
    // Show Real Values stands under what it reveals, the values the card and the list show
    NSStackView *sectionRow = MVPaneRow(_sections);
    _sectionRow = sectionRow;
    // as wide as each other where the pane has the room, and where it has not each as wide as its words, 4 points apart:
    // three as wide as Turkish's "Veritabanları", and as its own widths 6 apart, held the Inspector at 321 points, past its
    // 320. Under a fitting size's own priority, so that the pane's least width is its words'
    sectionRow.distribution = NSStackViewDistributionFill;
    sectionRow.spacing = 4;
    // one radio group to VoiceOver, each part a radio button by its name that says whether it is chosen, set on the cell:
    // VoiceOver meets a button's cell, never the button, and heard the three as plain buttons, none of them chosen
    sectionRow.accessibilityElement = YES;
    sectionRow.accessibilityRole = NSAccessibilityRadioGroupRole;
    sectionRow.accessibilityLabel = MVWord(@"Data");
    for (NSButton *section in _sections) section.cell.accessibilityRole = NSAccessibilityRadioButtonRole;
    for (NSUInteger i = 1; i < _sections.count; i++) {
      NSLayoutConstraint *alike = [_sections[i].widthAnchor constraintEqualToAnchor:_sections[0].widthAnchor];
      alike.priority = NSLayoutPriorityFittingSizeCompression - 1;
      alike.active = YES;
    }
    MVPaneFill(self, @[_head, [self containerChoice], _sectionRow, _search, _tree, _query, _card, _picture, [self gridPart], [self realBox], [self fileButtons], [self editRow]], 8);
    // the list gives way first, as it is the one that takes what room the pane has
    giving(_tree, NSLayoutRelationGreaterThanOrEqual, kListHigh, NSLayoutPriorityDragThatCannotResizeWindow + 4);
    for (NSView *preview in @[_card, _picture, _grid]) giving(preview, NSLayoutRelationEqual, kPreviewHigh, NSLayoutPriorityDragThatCannotResizeWindow + 5);
    _floors[0] = floorOf(_tree);
    _floors[1] = floorOf(_text.enclosingScrollView);
    _floors[2] = floorOf(_picture);
    _floors[3] = floorOf(_grid);
    // the note stands over the outline in the pane: in the outline, a scroll view, it was never laid out, 4 points wide
    [self addSubview:_noMatch];
    [NSLayoutConstraint activateConstraints:@[
      [_noMatch.centerXAnchor constraintEqualToAnchor:_tree.centerXAnchor],
      [_noMatch.centerYAnchor constraintEqualToAnchor:_tree.centerYAnchor],
      [_noMatch.widthAnchor constraintLessThanOrEqualToAnchor:_tree.widthAnchor
                                                     constant:-kNoteInset],
    ]];
    [self showPart:MVDataFiles];
    [self fontsChanged:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(fontsChanged:) name:MVPaneFontsChanged object:nil];
  }
  return self;
}

/// The size Settings › Text chose: the files' rows, the file's text and the grid's rows at it, what was open still open.
- (void)fontsChanged:(nullable NSNotification *)note {
  _tree.font = MVPaneFont(MVOutlineFontSize, NSFontWeightRegular);
  _text.font = MVPaneMono(MVLogFontSize, NSFontWeightRegular);
  _grid.font = MVPaneDigits(MVDataGridFontSize, NSFontWeightRegular);
  // the floors a short window leaves each, at the size chosen
  NSOutlineView *outline = _tree.outlineView;
  NSTableView *table = _grid.tableView;
  _floors[0].constant = kOverRows + kLeastRows * (outline.rowHeight + outline.intercellSpacing.height);
  _floors[1].constant = _floors[2].constant = MVLineHeight(_text.font) + 2 * _text.textContainerInset.height;
  _floors[3].constant = NSHeight(table.headerView.frame) + table.rowHeight + table.intercellSpacing.height;
}

/// The outline of the part shown, the search that filters it over it, and what it says where the search keeps no row.
- (void)makeTree {
  _search = MVPaneFilter(@"dataSearch", @"Filter", self, @selector(searched:));
  _tree = [MVOutline new];
  _tree.accessibilityLabel = MVWord(@"The app's data");
  _tree.outlineView.menu = MVCopyMenu(_tree);
  // the list takes the room the pane has: at a set height a container of a few folders filled it, and the room under
  // the buttons stood empty
  [_tree setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  __weak MVDataPane *weak = self;
  _tree.onSelect = ^(MVOutlineRow *row) {
    [weak selected:row];
  };
  _tree.outlineView.target = self;
  _tree.outlineView.doubleAction = @selector(openRow:);
  _noMatch = MVPaneNote(@"");
  _noMatch.alignment = NSTextAlignmentCenter;
  _noMatch.hidden = YES;
  _noMatch.translatesAutoresizingMaskIntoConstraints = NO;
}

/// Add File and Save side by side at the pane's foot, Save, its primary act, trailing; Reveal in Finder over them where the
/// container is on this Mac: three in a row would cut their words in Turkish.
- (NSView *)fileButtons {
  _reveal = MVPlaceButton(@"Reveal in Finder", @"dataReveal", self, @selector(reveal:));
  _pull = MVPlaceButton(@"Save All to Desktop", @"dataPull", self, @selector(pull:));
  _push = MVPlaceButton(@"Add File…", @"dataPush", self, @selector(push:));
  // a long name is cut in its middle, its ends being what tells one file from another, and widens no Inspector for it
  _pull.lineBreakMode = NSLineBreakByTruncatingMiddle;
  [_pull setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  [self nameTargets];
  // Save has the room Add File's words leave: at half the row each, its Turkish words made the Inspector wider
  NSStackView *row = MVPaneRow(@[_push, _pull]);
  row.distribution = NSStackViewDistributionFill;
  [_push setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  _fileButtons = MVPaneStack(@[_reveal, row], 8);
  return _fileButtons;
}

- (NSView *)realBox {
  _realBox = [NSButton checkboxWithTitle:MVWord(@"Show Real Values") target:self action:@selector(realChosen:)];
  _realBox.identifier = @"dataReal";
  // the least a pointer is sure to land on, its row as tall
  [_realBox.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  _realBox.toolTip = MVWord(@"Shows the values hidden as secrets in this window, until the pane hides");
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

- (NSArray<MVOutlineRow *> *)rows {
  return _tree.shownRows;
}

- (NSString *)said {
  return _head.said;
}

- (NSString *)preview {
  if (!_gridPart.hidden) return _grid.tabbed;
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
  for (NSView *view in @[_sectionRow, _search, _tree, _card, _realBox]) view.hidden = shut;
  if (!shut) return [self showPart:_part];
  _noMatch.hidden = _query.hidden = _picture.hidden = _gridPart.hidden = _fileButtons.hidden = _editRow.hidden = _containers.hidden = YES;
}

- (void)showPart:(MVDataPart)part {
  _part = part;
  for (MVAccentButton *section in _sections) {
    BOOL chosen = section.tag == part;
    section.hue = chosen ? MVAccent() : nil;
    section.cell.accessibilityValue = @(chosen);
  }
  _fileButtons.hidden = part != MVDataFiles;
  _reveal.hidden = ![_told[MVDataFiles][@"reveal"] boolValue];
  _query.hidden = part != MVDataSql;
  _editRow.hidden = YES;
  _chosen = nil;
  // a part's own words are sought in it: what was typed for another goes
  _search.stringValue = @"";
  _tree.filter = nil;
  [_tree selectKey:nil];
  [self showText:@""];
  [self list];
}

- (void)showText:(NSString *)text {
  _picture.hidden = _gridPart.hidden = YES;
  _card.hidden = NO;
  _text.string = text;
  NSString *const hints[] = {@"Choose a file to see it here", @"Choose a key to see its value here", @"Choose a table, or write a query, to see it here"};
  _hint.stringValue = MVWord(hints[_part]);
  _hint.hidden = text.length > 0;
}

- (void)list {
  NSDictionary *m = _told[_part];
  NSArray<MVOutlineRow *> *rows = _part == MVDataFiles ? MVDataTree(m[@"entries"] ?: @[]) : _part == MVDataPrefs ? MVDataPrefRows(m)
                                                                                                                 : MVDataSqlRows(m);
  _tree.rows = rows;
  // a preferences file and a database stand open as first told, their keys and tables in sight; what a person closes
  // stays closed, and the files' folders open as a person opens them
  NSMutableSet<NSString *> *open = nil;
  for (MVOutlineRow *row in _part == MVDataFiles ? @[] : rows)
    if (row.children.count && ![_opened containsObject:row.key]) {
      [_opened addObject:row.key];
      open = open ?: [_tree.expanded mutableCopy];
      [open addObject:row.key];
    }
  if (open) _tree.expanded = open;
  [_tree selectKey:_chosen];
  [self showFound];
}

/// Another app's rows: what stood open and was chosen of the one before goes, and its real values, which the parent hides
/// again for the app that came.
- (void)forgetTree {
  _realBox.state = NSControlStateValueOff;
  for (NSInteger k = 0; k < 3; k++) _told[k] = nil;
  [_opened removeAllObjects];
  _tree.expanded = [NSSet set];
  _chosen = nil;
}

- (BOOL)chosenIsFolder {
  return [_chosen hasPrefix:@"f:"] && [self isFolder:[_chosen substringFromIndex:2]];
}

/// A row a person chose, by a click or an arrow key; none leaves Save and Add File to the whole data.
- (void)selected:(nullable MVOutlineRow *)row {
  if (row) return [self chose:row.key];
  _chosen = nil;
  _editRow.hidden = YES;
  [self nameTargets];
}

- (BOOL)isFolder:(NSString *)path {
  for (NSDictionary *e in _told[MVDataFiles][@"entries"])
    if ([e[@"path"] isEqual:path] && [e[@"folder"] boolValue]) return YES;
  return NO;
}

- (void)nameTargets {
  NSString *path = [_chosen hasPrefix:@"f:"] ? [_chosen substringFromIndex:2] : nil;
  NSString *folder = self.chosenFolder;
  _pull.title = path.length ? MVFormat(@"Save “%@”", @[path.lastPathComponent]) : MVWord(@"Save All to Desktop");
  _pull.toolTip = path.length ? MVFormat(@"Copies %@ to a new folder on the Desktop", @[path]) : MVWord(@"Copies all the app's data to a new folder on the Desktop");
  _push.toolTip = folder.length ? MVFormat(@"Puts a file of this Mac in %@", @[folder]) : MVWord(@"Puts a file of this Mac in the top folder of the app's data");
}

- (void)choose:(NSString *)key {
  [_tree selectKey:key];
  [self chose:key];
}

/// What a row chosen does: a file shows, a table shows its rows, a key is to edit; a folder or a database is what Save,
/// Add File and a query act on, and opens as its triangle or a double-click opens it.
- (void)chose:(NSString *)key {
  NSString *what = key.length > 2 ? [key substringFromIndex:2] : @"";
  _chosen = key;
  _editRow.hidden = ![key hasPrefix:@"p:"];
  [self nameTargets];
  if ([key hasPrefix:@"f:"] && ![self isFolder:what]) return MVPaneSend(self, @{@"op": @"control", @"name": @"dataOpen", @"path": what});
  NSArray<NSString *> *parts = [what componentsSeparatedByString:@"\n"];
  if ([key hasPrefix:@"t:"]) return MVPaneSend(self, @{@"op": @"control", @"name": @"dataTable", @"path": parts.firstObject, @"table": parts.lastObject});
  if (![key hasPrefix:@"p:"]) return;
  _writes.stringValue = MVFormat(@"Writing quits %@", @[_appName ?: _app ?
                                                                         : @""]);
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
    [self forgetTree];
    _app = m[@"app"];
    // said whole in the window's own words, in the band: the parent's refusal, run through the table, came out half translated
    _lasting = MVFormat(@"The data of %@", @[app]);
    [_head say:_lasting];
    [_head tell:MVFormat(@"%@'s data opens only from a debuggable build. Install a debuggable build of yours to see its files, preferences and databases here.", @[app]) what:@"" tone:MVAnswerCaution];
    [self showText:@""];
    return [self shut:YES];
  }
  for (NSInteger i = 0; i < 3; i++)
    if ([m[@"part"] isEqual:kParts[i]]) {
      // another app's data: what was told of the one before goes
      BOOL moved = ![m[@"app"] isEqual:_app];
      if (moved) {
        [self forgetTree];
        _app = m[@"app"];
      }
      _appName = app;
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
  for (NSDictionary *t in m[@"tables"] ?: @[]) [text appendFormat:@"%@  ·  %@\n", t[@"name"], MVDataRowsOf(t)];
  if ([m[@"none"] isKindOfClass:NSString.class]) [text appendString:MVSentence(m[@"none"])];
  if ([m[@"text"] isKindOfClass:NSString.class]) [text appendString:m[@"text"]];
  if ([m[@"cut"] boolValue]) [text appendFormat:@"\n\n%@", MVWord(@"Only the start of the file is shown")];
  [self showText:text];
}

/// A table's rows or a query's under their columns, however many, with how many under them: all, or the first the
/// parent reads.
- (void)showTable:(NSDictionary *)m {
  NSArray *columns = [m[@"columns"] isKindOfClass:NSArray.class] ? m[@"columns"] : @[], *rows = [m[@"rows"] isKindOfClass:NSArray.class] ? m[@"rows"] : @[];
  [_grid showColumns:columns rows:rows];
  NSString *count = MVCount(rows.count);
  _gridNote.stringValue = [m[@"more"] boolValue] ? MVFormat(@"The first %@ rows", @[count]) : MVFormat(rows.count == 1 ? @"%@ row" : @"%@ rows", @[count]);
  _card.hidden = _picture.hidden = YES;
  _gridPart.hidden = NO;
}

@end
