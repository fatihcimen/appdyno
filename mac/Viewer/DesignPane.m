// The Design pane: the screen shown against a design's frame, as the parent compares them for `check_screen` `design`.
// What stands apart, what the screen is missing and what it adds, each by its words and how sure it is; one chosen is
// marked on the device's picture and said whole under the list. A Figma link is read with the token saved in Settings ›
// Figma, which the pane only asks about, and a frame's file, dropped or chosen, needs none.
#import "DesignPane.h"
#import "Choices.h"
#import "Figma.h"
#import "Place.h"
#import "Settings.h"
#import "Words.h"

/// The kinds a comparison finds, in the order the pane lists them: its word, and a symbol of its own.
static NSString *const kKinds[][3] = {
    {@"differs", @"Differs", @"arrow.left.arrow.right.circle"},
    {@"missing", @"Missing", @"minus.circle"},
    {@"extra", @"Extra", @"plus.circle"},
};
enum { kKindCount = sizeof kKinds / sizeof kKinds[0] };

/// The card's words, at the pane's own sizes, grown by the text size a person chose.
static const CGFloat kTitleSize = 13, kWordsSize = 12;

static NSInteger kindAt(NSString *kind) {
  for (NSInteger i = 0; i < kKindCount; i++)
    if ([kind isEqual:kKinds[i][0]]) return i;
  return 0;
}

NSString *MVDesignSymbol(NSString *kind) {
  return kKinds[kindAt(kind)][2];
}

NSString *MVDesignKind(NSString *kind) {
  return kKinds[kindAt(kind)][1];
}

static NSArray *listOf(id value) {
  return [value isKindOfClass:NSArray.class] ? value : @[];
}

static NSString *sureOf(NSDictionary *row) {
  NSDictionary *words = @{@"certain": @"Certain", @"likely": @"Likely"};
  return MVWord(words[row[@"confidence"]] ?: @"Needs a person");
}

NSString *MVDesignSays(NSDictionary *row) {
  return MVFindingWords([listOf(row[@"says"]) componentsJoinedByString:@"; "]);
}

NSDictionary *MVDesignPlaceOf(NSDictionary *row) {
  id place = row[@"screen"] ?: row[@"design"];
  return [place isKindOfClass:NSDictionary.class] ? place : nil;
}

NSString *MVDesignIn(NSPasteboard *board) {
  NSURL *url = [board readObjectsForClasses:@[NSURL.class] options:nil].firstObject;
  NSString *text = url ? nil : [board stringForType:NSPasteboardTypeString];
  if (!url && text) url = [NSURL URLWithString:[text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]];
  if (url.isFileURL) return [@[@"json", @"xml"] containsObject:url.pathExtension.lowercaseString] ? url.path : nil;
  BOOL figma = [url.scheme isEqual:@"https"] && ([url.host isEqual:@"figma.com"] || [url.host hasSuffix:@".figma.com"]);
  return figma ? url.absoluteString : nil;
}

@implementation MVDesignPane

@synthesize onSend = _onSend, head = _head;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _head = [[MVPaneHead alloc] initSaying:@"Compare the screen with a design's frame" refresh:@"designAgain" target:self action:@selector(again:)];
    _head.refresh.toolTip = MVWord(@"Compares the screen shown with the same frame again");
    _field = MVSendField(@"designFrame", @"Paste a Figma frame link, or drop a frame file", @"Figma frame link or frame file", self, @selector(compareTyped:));
    _field.delegate = self;
    _choose = [MVSymbolButton buttonNamed:@"designChoose" symbol:@"folder" size:14 label:@"Choose a Frame File…" target:self action:@selector(chooseFile:)];
    _choose.toolTip = MVWord(@"Chooses a frame's file: Figma's JSON or XML, or appdyno's own JSON");
    _compare = MVPlaceButton(@"Compare", @"designCompare", self, @selector(compareTyped:));
    _settings = MVPlaceButton(@"Open Settings…", @"designSettings", self, @selector(openSettings:));
    NSTextField *needs = MVPaneNote(@"A Figma link needs a token, saved in Settings › Figma. A frame's file needs none.");
    _token = MVPaneStack(@[needs, MVPaneFoot(@[], @[_settings])], 6);
    _token.hidden = YES;
    _list = [MVList new];
    _list.accessibilityLabel = MVWord(@"Design differences");
    [_list setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    _list.hidden = YES;
    __weak MVDesignPane *weak = self;
    _list.onSelect = ^(MVRow *row) {
      [weak mark:row.key];
    };
    [self offerOnRows];
    _cardTitle = MVWrappedText(@"", MVStyleStrong);
    _cardWords = MVPaneNote(@"");
    _cardWords.maximumNumberOfLines = 0;
    _cardWords.selectable = YES;
    for (NSTextField *said in @[_cardTitle, _cardWords]) MVHoldContent(said);
    NSStackView *card = MVPaneStack(@[_cardTitle, _cardWords, [self cardButtons]], 6);
    [card setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _card = MVCardInset(card, 8, 12);
    _card.hidden = YES;
    _notes = MVPaneNote(@"");
    _notes.maximumNumberOfLines = 0;
    _notes.selectable = YES;
    _notes.hidden = YES;
    NSStackView *ask = MVPaneFoot(@[], @[_choose, _compare]);
    NSStackView *stack = MVPaneFill(self, @[_head, MVFieldPlate(_field, nil), ask, _token, _list, _card, _notes, MVPaneGap()], 10);
    [_card.widthAnchor constraintEqualToAnchor:stack.widthAnchor].active = YES;
    [self registerForDraggedTypes:@[NSPasteboardTypeFileURL, NSPasteboardTypeURL, NSPasteboardTypeString]];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(figmaChanged:) name:MVFigmaChanged object:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(fontsChanged:) name:MVPaneFontsChanged object:nil];
    [self fontsChanged:nil];
    [self enableActs];
    [self enableCompare];
  }
  return self;
}

- (void)dealloc {
  [NSNotificationCenter.defaultCenter removeObserver:self];
}

/// How Figma's token stands is asked each time the pane comes into sight; a mark stays on the picture only while it shows.
- (void)setWatching:(BOOL)watching {
  if (watching == _watching) return;
  _watching = watching;
  if (watching) MVFigmaAsk(@"status", nil);
  else [self mark:nil];
}

- (void)focus {
  [self.window makeFirstResponder:_field];
}

/// Nothing named is nothing to compare: Compare waits for a frame, Refresh for one that was compared.
- (void)enableCompare {
  BOOL named = [_field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length > 0;
  _compare.enabled = named;
  _compare.toolTip = MVWord(named ? @"Compares the screen shown with the frame" : @"Paste a Figma link or choose a frame's file first");
  if (!_head.refresh.busy) _head.refresh.enabled = _asked != nil;
}

- (void)controlTextDidChange:(NSNotification *)note {
  [self enableCompare];
  [self sayToken];
}

- (void)compareTyped:(id)sender {
  [self compare:_field.stringValue];
}

- (void)compare:(NSString *)design {
  NSString *asked = [design stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
  if (!asked.length) return [self focus];
  _field.stringValue = asked;
  _asked = asked;
  [self enableCompare];
  [_head.band sending:MVWord(@"Comparing with the design")];
  _head.refresh.busy = YES;
  [self sayToken];
  MVPaneSend(self, @{@"op": @"control", @"name": @"designCompare", @"design": asked});
}

- (void)again:(id)sender {
  if (_asked) [self compare:_asked];
}

- (void)chooseFile:(id)sender {
  if (MVPlaceIsBehind()) return MVOpenOutside(@"frame panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = @[@"json", @"xml"];
#pragma clang diagnostic pop
  panel.message = MVWord(@"Chooses a frame's file: Figma's JSON or XML, or appdyno's own JSON");
  __weak MVDesignPane *weak = self;
  [panel beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK && panel.URL.path) [weak compare:panel.URL.path];
                }];
}

- (void)openSettings:(id)sender {
  [MVSettings.shared show];
}

/// A Figma link with no token saved says where to save one, once the parent has said how the token stands: before that,
/// nothing is known, and nothing is said.
- (void)sayToken {
  MVFigma *figma = MVFigma.shared;
  NSString *typed = _field.stringValue;
  BOOL link = [typed hasPrefix:@"https://"] && [typed containsString:@"figma.com"];
  _token.hidden = !(figma.known && !figma.saved && (link || !_compared));
}

- (void)figmaChanged:(NSNotification *)note {
  [self sayToken];
  [self enableActs];
}

/// The card's words and the notes at the size a person chose.
- (void)fontsChanged:(nullable NSNotification *)note {
  _cardTitle.font = MVPaneFont(kTitleSize, NSFontWeightSemibold);
  _cardWords.font = _notes.font = MVPaneFont(kWordsSize, NSFontWeightRegular);
}

/// Esc closes the comparison over the device, where the pane has the keyboard: on the device, Esc is the device's key.
- (void)cancelOperation:(id)sender {
  if (self.onCompare) self.onCompare(nil);
}

- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender {
  return MVDesignIn(sender.draggingPasteboard) ? NSDragOperationCopy : NSDragOperationNone;
}

- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
  NSString *design = MVDesignIn(sender.draggingPasteboard);
  if (design) [self compare:design];
  return design != nil;
}

- (void)choose:(nullable NSString *)key {
  [_list selectKey:key];
  [self mark:key];
}

- (nullable NSDictionary *)chosenRow {
  NSArray *rows = listOf(_compared[@"rows"]);
  NSInteger at = _chosen ? _chosen.integerValue : -1;
  return _chosen && at >= 0 && at < (NSInteger)rows.count ? rows[at] : nil;
}

/// The difference chosen, marked where it stands on the picture and said whole under the list; none takes the mark away.
- (void)mark:(nullable NSString *)key {
  _chosen = [key copy];
  NSDictionary *row = [self chosenRow];
  BOOL shown = !_card.hidden;
  _card.hidden = !row;
  if (row) {
    _cardTitle.stringValue = [NSString stringWithFormat:@"%@: “%@”", MVWord(MVDesignKind(row[@"kind"])), row[@"label"] ?: @""];
    NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObjects:MVCapitalized(MVDesignSays(row)), sureOf(row), nil];
    NSDictionary *node = [row[@"node"] isKindOfClass:NSDictionary.class] ? row[@"node"] : nil;
    if (node[@"id"]) [lines addObject:MVFormat(@"Node %@", @[[node[@"id"] description]])];
    _cardWords.stringValue = [lines componentsJoinedByString:@"\n"];
    if (!shown) dispatch_async(dispatch_get_main_queue(), ^{
      [self->_list showSelected];
    });
  }
  [self enableActs];
  NSDictionary *place = row ? MVDesignPlaceOf(row) : nil;
  if (!place && !_marked) return;
  _marked = place != nil;
  if (self.onMark) self.onMark(place);
}

/// One difference: its words, then what stands apart and how sure, with the kind's own symbol.
- (MVRow *)rowOf:(NSDictionary *)d at:(NSUInteger)at {
  MVRow *row = [MVRow new];
  NSInteger kind = kindAt(d[@"kind"]);
  row.title = [d[@"label"] length] ? [NSString stringWithFormat:@"“%@”", d[@"label"]] : MVWord(kKinds[kind][1]);
  row.detail = [@[MVDesignSays(d), sureOf(d)] componentsJoinedByString:@" · "];
  row.wraps = YES;
  row.help = [d[@"line"] description] ?: row.detail;
  row.symbol = kKinds[kind][2];
  row.tint = kind == 1 ? MVRed() : kind == 0 ? MVOrange()
                                             : MVQuietColor();
  row.key = @(at).stringValue;
  return row;
}

/// The differences under a heading for each kind, counted, in the order the parent found them.
- (void)list {
  NSMutableArray<MVRow *> *kinds[kKindCount] = {[NSMutableArray array], [NSMutableArray array], [NSMutableArray array]};
  NSArray *rows = listOf(_compared[@"rows"]);
  for (NSUInteger at = 0; at < rows.count; at++)
    if ([rows[at] isKindOfClass:NSDictionary.class]) [kinds[kindAt(rows[at][@"kind"])] addObject:[self rowOf:rows[at] at:at]];
  NSMutableArray<MVRow *> *all = [NSMutableArray array];
  for (NSInteger i = 0; i < kKindCount; i++) {
    if (!kinds[i].count) continue;
    [all addObject:[MVRow headerNamed:[NSString stringWithFormat:@"%@ · %@", MVWord(kKinds[i][1]), MVCount(kinds[i].count)]]];
    [all addObjectsFromArray:kinds[i]];
  }
  _list.rows = all;
  _list.hidden = !_compared;
}

/// The head says what was compared with what, and what was found; the notes under the list, what was not compared.
- (void)sayCompared {
  NSDictionary *c = _compared, *frame = [c[@"frame"] isKindOfClass:NSDictionary.class] ? c[@"frame"] : @{};
  NSUInteger counts[kKindCount] = {0};
  for (NSDictionary *d in listOf(c[@"rows"]))
    if ([d isKindOfClass:NSDictionary.class]) counts[kindAt(d[@"kind"])]++;
  NSMutableArray<NSString *> *head = [NSMutableArray arrayWithObjects:MVFormat(@"“%@” on %@", @[[frame[@"name"] description] ?: @"", [c[@"device"] description] ?: @""]), MVFormat(@"%@ of %@ matched: %@ differ, %@ missing, %@ extra", @[MVCount([c[@"matched"] unsignedIntegerValue]), MVCount([c[@"compared"] unsignedIntegerValue]), MVCount(counts[0]), MVCount(counts[1]), MVCount(counts[2])]), nil];
  if ([c[@"below"] integerValue] > 0) [head addObject:MVFormat(@"%@ below the screen were not looked for", @[MVCount([c[@"below"] unsignedIntegerValue])])];
  if (!listOf(c[@"rows"]).count) [head addObject:MVWord(@"No difference found by this comparison.")];
  [_head say:[head componentsJoinedByString:@"\n"]];
  NSMutableArray<NSString *> *notes = [NSMutableArray array];
  for (id part in listOf(c[@"notCompared"])) [notes addObject:MVFormat(@"Not compared: %@", @[MVFindingWords([part description])])];
  if ([c[@"noPicture"] length]) [notes addObject:MVFormat(@"No picture of the frame: %@", @[MVFindingWords([c[@"noPicture"] description])])];
  for (id part in listOf(c[@"unread"])) [notes addObject:MVFormat(@"Not read of the file: %@", @[[part description]])];
  _notes.stringValue = [notes componentsJoinedByString:@"\n"];
  _notes.hidden = !notes.count;
}

/// The parent's `design` answer: a step of the compare, the comparison, why there is none, or what a comment came to.
- (void)show:(NSDictionary *)m {
  if (m[@"posted"]) return [self posted:m];
  if (!m[@"ok"]) return [_head show:m];
  _head.refresh.busy = NO;
  NSDictionary *compared = [m[@"compared"] isKindOfClass:NSDictionary.class] ? m[@"compared"] : nil;
  if (![m[@"ok"] boolValue] || !compared) return [_head show:m];
  [_head clear];
  [self mark:nil];
  _compared = compared;
  [self sayCompared];
  [self list];
  [self sayToken];
  if (self.onCompare) self.onCompare(compared);
}

- (NSString *)said {
  return _head.said;
}

- (NSArray<MVRow *> *)rows {
  return _list.rows;
}

/// The card's words wrap at the width the pane has, as the Accessibility pane's do.
- (void)layout {
  CGFloat wide = NSWidth(self.bounds) - 24;
  for (NSTextField *said in @[_cardTitle, _cardWords, _notes])
    if (wide > 0 && said.preferredMaxLayoutWidth != wide) said.preferredMaxLayoutWidth = wide;
  [super layout];
}

@end
