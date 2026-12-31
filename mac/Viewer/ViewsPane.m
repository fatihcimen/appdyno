// The Views pane: the app's native views as `read_screen` `views` reads them, the call an agent makes, read by the parent
// as the pane shows and again each time the screen changes and stands still, with nothing to press; drawn in 3D from a
// picture of the screen over an outline of them a person searches, the two split as a person drags; and the one chosen
// whole with the constraints that place it, as the same call with a selector gives them. A Flutter app's own widgets,
// which the same call reads from its Dart VM service, follow as rows, each marked where the screen shows its words.
#import "ViewsPane.h"
#import "EmptyState.h"
#import "PaneFrame.h"
#import "Place.h"
#import "RowCopy.h"
#import "Toast.h"
#import "Window.h"
#import "Words.h"

/// The picture's height as the pane first shows, and the least a drag leaves it and the outline; the card of the view
/// chosen. The list between them had room for two rows at the Inspector's height: the picture and the card give it some
/// of theirs, and a person drags the split for more.
static const CGFloat kSceneHigh = 236, kSceneLeast = 120, kListLeast = 160, kDetailHigh = 172, kDetailLeast = 124;
/// The picture's size on the planes, past the picture's own: a view turned near, or zoomed in, keeps its detail.
static const CGFloat kPictureFits = 300;
/// Past this many views and widgets, a read's planes and rows are made off the main thread: 3,000 held it 200 ms, and
/// 240 ms read again.
static const NSUInteger kMadeAside = 500;
/// How the views stand as the pane first shows them: turned a little, their layers apart, so that they read as layers.
static const double kFirstYaw = -28, kFirstPitch = 12, kFirstSpread = 0.5;

/// A view's least height, kept as the divider is dragged and let go of for a window too short for all the pane holds; and
/// under it the floor the window is held to, what the view needs to be used.
static void least(NSView *view, CGFloat high, CGFloat floor) {
  NSLayoutConstraint *least = [view.heightAnchor constraintGreaterThanOrEqualToConstant:high];
  least.priority = NSLayoutPriorityDragThatCannotResizeWindow + 5;
  least.active = YES;
  [view.heightAnchor constraintGreaterThanOrEqualToConstant:floor].active = YES;
}

@implementation MVViewsPane {
  /// What it read, and when: it reads again by itself as the screen changes, and a person sees it did.
  MVPaneHead *_head;
  NSTextField *_when;
  /// What the card says with no view chosen, in words, not the card's code.
  NSTextField *_hint;
  NSButton *_probe, *_copy;
  /// In place of the views while none are read, in a room of its own: they are being read, or why they are not.
  MVEmptyState *_none;
  NSView *_room;
  /// The picture, the list and the view chosen: shown only while there are views to show, else the pane says why.
  NSArray<NSView *> *_shown;
  /// The picture of the screen the views are cut from, as the parent saved it.
  NSString *_file;
  NSSlider *_spread;
  /// The picture over the outline, a person dragging between them.
  NSSplitView *_split;
  NSSearchField *_search;
  MVOutline *_tree;
  /// Each view's key by its index in the read, NSNull for one not drawn; the rows that hold others, told before.
  NSArray *_keys;
  NSMutableSet<NSString *> *_seen;
  NSTextView *_text;
  NSArray<NSDictionary *> *_views;
  /// A Flutter app's own widgets, as the same read gives them.
  NSArray<NSDictionary *> *_widgets;
  /// What the parent last said of the view chosen: its constraints, or why not.
  NSDictionary *_placed;
  /// The screen's size the parent gives, in the units of the places read: what marks a widget where no view is read.
  CGSize _given;
  BOOL _marked;
  /// The views are an Android app's, which a layout's parameters place, not constraints.
  BOOL _android;
  /// A read's planes and rows being made off the main thread, only the newest shown; a picture taken as it was made.
  BOOL _making;
  NSUInteger _generation;
  NSString *_later;
}

@synthesize onSend = _onSend, watching = _watching, head = _head, column = _column;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _views = @[];
    _widgets = @[];
    _keys = @[];
    _seen = [NSMutableSet set];
    // no Refresh: its views are the screen, read again as the screen changes, so a read asked for could show nothing new
    _head = [[MVPaneHead alloc] initSaying:@"" refresh:nil target:nil action:nil];
    _when = MVPaneNote(@"");
    _when.hidden = YES;
    _probe = MVPlaceButton(@"Restart With In-App Capture", @"viewsProbe", self, @selector(probe:));
    _probe.toolTip = MVWord(@"Restarts the app in front with in-app capture, which reads its views");
    _probe.hidden = YES;
    _none = [[MVEmptyState alloc] initWithName:@"viewsNone" symbol:@"square.3.layers.3d" acts:@[_probe] inPane:YES];
    _room = _none.room;
    [self wait:@"Reading the views"];
    _scene = [[MVViewsScene alloc] initWithFrame:NSMakeRect(0, 0, 288, kSceneHigh)];
    least(_scene, kSceneLeast, kSceneLeast);
    NSLayoutConstraint *high = [_scene.heightAnchor constraintEqualToConstant:kSceneHigh];
    high.priority = NSLayoutPriorityDefaultLow - 1;
    high.active = YES;
    [_scene turnTo:kFirstYaw pitch:kFirstPitch];
    _scene.spread = kFirstSpread;
    __weak MVViewsPane *weak = self;
    _scene.onChoose = ^(NSInteger at) {
      [weak choose:at];
    };
    _spread = [NSSlider sliderWithValue:kFirstSpread minValue:0 maxValue:1 target:self action:@selector(spreadChanged:)];
    _spread.identifier = @"viewsSpread";
    _spread.accessibilityLabel = MVWord(@"How far apart the layers stand");
    _spread.continuous = YES;
    _copy = [MVSymbolButton buttonNamed:@"viewsCopy" symbol:@"photo.on.rectangle" size:13 label:@"Copy Picture" target:self action:@selector(copyPicture:)];
    _copy.toolTip = MVWord(@"Copies a picture of the chosen view, as the screen shows it");
    NSButton *front = MVPlaceButton(@"Face Front", @"viewsFront", self, @selector(faceFront:));
    front.toolTip = MVWord(@"Turns the views to face you, as the screen shows them");
    NSStackView *spreadRow = [NSStackView stackViewWithViews:@[MVText(@"Spread", MVStyleSub), _spread, front, _copy]];
    spreadRow.spacing = 8;
    [spreadRow setCustomSpacing:14 afterView:_spread];
    _tree = [MVOutline new];
    _tree.inColumn = YES;
    _tree.accessibilityLabel = MVWord(@"Views");
    _tree.outlineView.menu = MVCopyMenu(_tree);
    // the outline a row at the least, under its search
    least(_tree, kListLeast, _tree.rowHeight);
    _tree.onSelect = ^(MVOutlineRow *row) {
      [weak chooseRow:row];
    };
    NSView *card = nil;
    _text = MVReadText(@"viewsDetail", @"The view chosen", &card);
    // what places the view shows under what is known of it, where the window has the room past the outline's rows; a drag
    // of the split takes none of it, which came back as the mouse let go, and the picture with it
    NSLayoutConstraint *tall = [card.heightAnchor constraintEqualToConstant:kDetailHigh];
    tall.priority = NSLayoutPriorityDragThatCannotResizeWindow + 1;
    tall.active = [card.heightAnchor constraintGreaterThanOrEqualToConstant:kDetailLeast].active = YES;
    _hint = MVHintIn(card);
    _shown = @[[self splitOf:MVPaneStack(@[MVCardInset(_scene, 2, 2), MVPaneNote(@"Drag to turn · Click again for the view behind"), spreadRow], 6)], card];
    _column = [[MVPaneFrame alloc] initIn:self segments:nil head:_head narrows:@[_search] shows:[@[_when, _room] arrayByAddingObjectsFromArray:_shown] adds:@[] acts:@[]];
    [self showParts];
    [self showDetail];
  }
  return self;
}

/// The picture over the outline: a drag between them gives one the other's room, the picture keeping its
/// height as the pane grows, the outline taking what it gains.
- (NSSplitView *)splitOf:(NSView *)picture {
  _search = MVPaneFilter(@"viewsSearch", @"Filter", self, @selector(searched:));
  _split = [MVRoomSplit new];
  _split.vertical = NO;
  _split.identifier = @"viewsSplit";
  [_split addArrangedSubview:picture];
  [_split addArrangedSubview:MVPaneStack(@[_tree], 0)];
  [_split setHoldingPriority:NSLayoutPriorityDefaultLow + 10 forSubviewAtIndex:0];
  [_split setHoldingPriority:NSLayoutPriorityDefaultLow forSubviewAtIndex:1];
  // the picture and the outline each fill their side, where a stack left them their least, and the split all the pane
  // the rest leave it: no height of its own held it at its sides' least, and the divider could not be dragged
  for (NSStackView *side in _split.arrangedSubviews) side.distribution = NSStackViewDistributionFill;
  // a split shares its room as its sides stood: the picture at its own height as it first has room, not at its least
  [picture setFrameSize:picture.fittingSize];
  // over both sides' holding: under the picture's, its hold was weighed against the split's own height, and a drag down
  // was given nothing; which side takes what the pane gains is still theirs to say
  NSLayoutConstraint *tall = [_split.heightAnchor constraintEqualToConstant:1e4];
  tall.priority = NSLayoutPriorityDefaultLow + 20;
  tall.active = YES;
  return _split;
}

- (void)searched:(id)sender {
  _tree.filter = _search.stringValue;
}

/// Face Front: the views as the screen shows them, their layers as far apart as they stand.
- (void)faceFront:(id)sender {
  [_scene turnTo:0 pitch:0];
}

/// A row chosen, by a click or an arrow key: its view chosen on the picture, or a widget marked where its words stand.
- (void)chooseRow:(nullable MVOutlineRow *)row {
  if ([row.key hasPrefix:@"w:"]) return [self chooseWidget:[row.key substringFromIndex:2].integerValue];
  NSUInteger at = row ? [_keys indexOfObject:row.key] : NSNotFound;
  // a row chosen by a click on the picture is chosen already
  if (at != NSNotFound && (NSInteger)at != _scene.chosen) [self choose:(NSInteger)at];
}

/// A mark stays on the picture only while the pane shows.
- (void)setWatching:(BOOL)watching {
  if (watching == _watching) return;
  _watching = watching;
  MVPaneWatch(self, @"views", watching, nil);
  if (watching) return;
  [self mark:-1];
  // they are read again as the pane next shows: until then nothing of the last read stays, its views, their planes and
  // rows, nor the picture they are cut from, decoded and on the GPU
  _views = @[];
  _widgets = @[];
  _file = nil;
  _placed = nil;
  _when.stringValue = @"";
  // and a read being made is not shown
  _generation++;
  _making = NO;
  _later = nil;
  [_scene showViews:_views picture:nil];
  _keys = @[];
  [_seen removeAllObjects];
  _tree.rows = @[];
  [self wait:@"Reading the views"];
  [self showParts];
  [self showDetail];
}

- (void)probe:(id)sender {
  _probe.hidden = YES;
  MVPaneSend(self, @{@"op": @"control", @"name": @"viewsProbe"});
}

- (void)spreadChanged:(NSSlider *)sender {
  _scene.spread = sender.doubleValue;
}

/// The parent's `answer`: a line of progress, the views read or why not, or the constraints of the view chosen.
- (void)show:(NSDictionary *)m {
  if ([m[@"line"] isKindOfClass:NSString.class]) return _room.hidden ? [_head say:MVSentence(m[@"line"])] : [self wait:MVSentence(m[@"line"])];
  [self readAt:m[@"read"]];
  // a read by itself that found the views shown: when it read, and the screen as it is now, the view chosen kept
  if (!m[@"ok"] && !m[@"picked"]) return [self showPicture:m[@"picture"]];
  if (m[@"picked"]) {
    if ([m[@"picked"] integerValue] != _scene.chosen) return;
    _placed = m;
    return [self showDetail];
  }
  BOOL ok = [m[@"ok"] boolValue];
  NSArray *views = ok && [m[@"views"] isKindOfClass:NSArray.class] ? m[@"views"] : @[];
  NSArray *widgets = ok && [m[@"widgets"] isKindOfClass:NSArray.class] ? m[@"widgets"] : @[];
  NSString *file = [m[@"picture"] isKindOfClass:NSString.class] ? m[@"picture"] : nil;
  // a read that comes once the pane has gone keeps no picture: the next show reads again
  MVViewsMade *made = [_scene planesOf:views picture:file && _watching ? MVPictureFitting(file, NSMakeSize(kPictureFits, kPictureFits), NULL) : nil];
  NSMutableArray *keys = [NSMutableArray array];
  __block NSArray<MVOutlineRow *> *rows = nil;
  void (^making)(void) = ^{ rows = MVViewsRows(views, widgets, keys); };
  NSUInteger generation = ++_generation;
  _making = views.count + widgets.count >= kMadeAside;
  if (!_making) {
    making();
    return [self took:m made:made rows:rows keys:keys];
  }
  // the planes and the rows at once, each on a thread of its own; what was shown stays until they are
  dispatch_group_t group = dispatch_group_create();
  dispatch_queue_t aside = dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0);
  dispatch_group_async(group, aside, ^{ [made make]; });
  dispatch_group_async(group, aside, making);
  __weak MVViewsPane *weak = self;
  dispatch_group_notify(group, dispatch_get_main_queue(), ^{
    MVViewsPane *pane = weak;
    if (pane && generation == pane->_generation) [pane took:m made:made rows:rows keys:keys];
  });
}

/// A read with its planes and rows made: shown, and what it read said.
- (void)took:(NSDictionary *)m made:(MVViewsMade *)made rows:(NSArray<MVOutlineRow *> *)rows keys:(NSArray *)keys {
  BOOL ok = [m[@"ok"] boolValue];
  _making = NO;
  _views = made.views;
  _widgets = ok && [m[@"widgets"] isKindOfClass:NSArray.class] ? m[@"widgets"] : @[];
  _android = [m[@"platform"] isEqual:@"android"];
  NSDictionary *size = [m[@"screen"] isKindOfClass:NSDictionary.class] ? m[@"screen"] : nil;
  _given = CGSizeMake([size[@"w"] doubleValue], [size[@"h"] doubleValue]);
  _probe.hidden = ![m[@"probe"] boolValue];
  _file = [m[@"picture"] isKindOfClass:NSString.class] ? m[@"picture"] : nil;
  [self mark:-1];
  _placed = nil;
  // shown before it is given its views: a picture hidden as they came drew none once it showed
  [self showParts];
  [_scene showMade:made];
  _keys = keys;
  NSString *count = @(MVViewsShown(_views).count).stringValue;
  [self tellRows:rows];
  NSString *framework = [m[@"framework"] isKindOfClass:NSString.class] ? m[@"framework"] : nil;
  // a Flutter app's own widgets first: the views under them are Flutter's, as their count beside it says enough of
  NSString *drawn = _widgets.count ? MVFormat(@"%@ Flutter widgets, %@ views", @[@(_widgets.count).stringValue, count]) : framework ? MVFormat(@"%@ views, mostly %@", @[count, MVWord(framework)])
                                                                                                                                    : MVFormat(@"%@ views drawn", @[count]);
  NSUInteger first = [drawn rangeOfString:@","].location;
  if (!ok) [_head say:@""];
  else if (first == NSNotFound) [_head say:drawn];
  else [_head say:[drawn substringToIndex:first] then:[drawn substringFromIndex:first]];
  // why none were read, whole, where they would stand, over what a person can do
  _none.waits = NO;
  [_none say:MVWord(@"No views to show") words:ok ? @"" : MVCapitalized(MVSentence([m[@"text"] description] ?: @""))];
  [self showParts];
  [self showDetail];
  if (_later) [self showPicture:_later];
}

/// The rows of a read, the choice gone with the views it was of: each row that holds others and was never told stands
/// open, and what a person closed stays closed as the screen is read again.
- (void)tellRows:(NSArray<MVOutlineRow *> *)rows {
  NSMutableSet<NSString *> *open = [_tree.expanded mutableCopy];
  NSMutableArray<MVOutlineRow *> *more = [rows mutableCopy];
  for (NSUInteger i = 0; i < more.count; i++) {
    MVOutlineRow *row = more[i];
    if (!row.children) continue;
    if (![_seen containsObject:row.key]) [open addObject:row.key];
    [_seen addObject:row.key];
    [more addObjectsFromArray:row.children];
  }
  // opened before the rows are told: the outline opens again at once what is all open, and tells its rows once
  if (![open isEqual:_tree.expanded]) {
    _tree.rows = @[];
    _tree.expanded = open;
  }
  _tree.rows = rows;
  [_tree selectKey:nil];
}

/// The views shown drawn from a picture taken anew, as words a view draws by itself changed: the view chosen stays.
- (void)showPicture:(id)file {
  if (![file isKindOfClass:NSString.class] || !_watching) return;
  // the read being made takes it as it shows
  _later = _making ? file : nil;
  if (_making || !_views.count) return;
  _file = file;
  [_scene showPicture:MVPictureFitting(file, NSMakeSize(kPictureFits, kPictureFits), NULL)];
}

/// When the views shown were read, on this Mac's clock: they are read again as the screen changes, with no button.
- (void)readAt:(id)read {
  if (![read isKindOfClass:NSNumber.class]) return;
  _when.stringValue = MVViewsReadAt(read);
  _when.hidden = !_views.count && !_widgets.count;
}

/// None stand while they are read: what is done meanwhile, in the pane's words or as given.
- (void)wait:(NSString *)words {
  _none.waits = YES;
  [_none say:MVWord(words) words:@""];
}

/// Empty cards say nothing: with no views read, the pane is its words alone.
- (void)showParts {
  BOOL any = _views.count || _widgets.count;
  for (NSView *part in _shown) part.hidden = !any;
  _room.hidden = any;
  _column.hasNarrows = any;
  _when.hidden = !any || !_when.stringValue.length;
}

- (void)choose:(NSInteger)at {
  _scene.chosen = at;
  NSInteger chosen = _scene.chosen;
  id key = chosen >= 0 && chosen < (NSInteger)_keys.count ? _keys[(NSUInteger)chosen] : nil;
  [_tree selectKey:key == NSNull.null ? nil : key];
  [self mark:_scene.chosen];
  _placed = nil;
  [self showDetail];
  if (_scene.chosen >= 0) MVPaneSend(self, @{@"op": @"control", @"name": @"viewsPick", @"at": @(_scene.chosen)});
}

/// A widget chosen: marked where the element that shows its words stands, and said whole.
- (void)chooseWidget:(NSInteger)at {
  if (at < 0 || at >= (NSInteger)_widgets.count) return;
  _scene.chosen = -1;
  NSDictionary *w = _widgets[at];
  [self markRect:[w[@"rect"] isKindOfClass:NSDictionary.class] ? w[@"rect"] : nil];
  _hint.hidden = YES;
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObjects:[w[@"type"] description] ?: @"", MVAboutWidget(w), nil];
  [lines addObject:[w[@"ref"] length] ? MVFormat(@"Its words are those of %@ on the screen", @[w[@"ref"]]) : MVWord(@"Its words are on no one element of the screen")];
  _text.string = [lines componentsJoinedByString:@"\n"];
}

/// The view chosen, marked where it stands on the device's picture; none takes the mark away.
- (void)mark:(NSInteger)at {
  [self markRect:at >= 0 && at < (NSInteger)_views.count ? _views[at][@"rect"] : nil];
}

- (void)markRect:(nullable NSDictionary *)r {
  CGSize screen = _scene.screen.width > 0 ? _scene.screen : _given;
  if ((!r || screen.width <= 0) && !_marked) return;
  _marked = r && screen.width > 0;
  if (!self.onMark) return;
  self.onMark(_marked ? @{@"x": @([r[@"x"] doubleValue] / screen.width),
                          @"y": @([r[@"y"] doubleValue] / screen.height),
                          @"w": @([r[@"width"] doubleValue] / screen.width),
                          @"h": @([r[@"height"] doubleValue] / screen.height)}
                      : nil);
}

/// The view chosen, cut from the picture of the screen at its frame, to the board as an image.
- (void)copyPicture:(id)sender {
  NSInteger at = _scene.chosen;
  CGSize screen = _scene.screen;
  NSImage *picture = _file && at >= 0 && at < (NSInteger)_views.count ? [[NSImage alloc] initWithContentsOfFile:_file] : nil;
  CGImageRef whole = [picture CGImageForProposedRect:NULL context:nil hints:nil];
  if (!whole || screen.width <= 0) return;
  // the picture's pixels to a tap unit, the frame's unit; its rows run down from the top, as a frame's y does
  double k = CGImageGetWidth(whole) / screen.width;
  NSDictionary *r = _views[at][@"rect"];
  CGImageRef part = CGImageCreateWithImageInRect(whole, CGRectIntegral(CGRectMake([r[@"x"] doubleValue] * k, [r[@"y"] doubleValue] * k, [r[@"width"] doubleValue] * k, [r[@"height"] doubleValue] * k)));
  if (!part) return;
  NSImage *image = [[NSImage alloc] initWithCGImage:part size:NSZeroSize];
  CGImageRelease(part);
  NSPasteboard *board = MVPlaceBoard();
  [board clearContents];
  // its button is a picture alone, with no words to turn to Copied: said at the pane's foot
  if ([board writeObjects:@[image]]) MVToast(self, MVWord(@"Copied"), nil, nil);
}

/// The view chosen whole: its class, what it shows, its frame, and the constraints or layout parameters that place it
/// as they come.
- (void)showDetail {
  NSInteger at = _scene.chosen;
  _copy.enabled = _file && at >= 0 && at < (NSInteger)_views.count;
  _hint.hidden = at >= 0 && at < (NSInteger)_views.count;
  if (!_hint.hidden) {
    _hint.stringValue = _views.count ? MVWord(@"Choose a view on the picture or in the list") : @"";
    _text.string = @"";
    return;
  }
  NSDictionary *v = _views[at];
  NSMutableArray<NSString *> *placed = [NSMutableArray array];
  if (!_placed) [placed addObject:MVWord(_android ? @"Reading its layout parameters" : @"Reading its constraints")];
  else if (![_placed[@"ok"] boolValue]) [placed addObject:MVCapitalized(MVSentence([_placed[@"text"] description] ?: @""))];
  // a constraint is code, as an agent reads it; what says why there is none is said
  else
    for (id line in [_placed[@"constraints"] isKindOfClass:NSArray.class] ? _placed[@"constraints"] : @[]) [placed addObject:MVSentence([line description])];
  [_text.textStorage setAttributedString:MVViewSaid(v, MVWord(_android ? @"Layout parameters" : @"Constraints"), placed)];
}

- (NSDictionary *)clickAt:(NSDictionary *)m {
  [_scene turnTo:0 pitch:0];
  if (m[@"spread"]) _spread.doubleValue = _scene.spread = [m[@"spread"] doubleValue];
  [self.window layoutIfNeeded];
  NSPoint at = [_scene pointOf:NSMakePoint([m[@"x"] doubleValue], [m[@"y"] doubleValue])];
  BOOL found = self.window && !_scene.isHiddenOrHasHiddenAncestor && NSPointInRect(at, _scene.bounds);
  if (found) MVRealClick(self.window, [_scene convertPoint:at toView:nil]);
  return MVClickAnswer(@{@"op": @"clicked", @"name": @"viewsScene", @"found": @(found)});
}

- (NSArray<MVOutlineRow *> *)rows {
  return _tree.shownRows;
}

- (NSString *)said {
  return _head.said;
}

- (NSString *)detail {
  return _hint.hidden ? _text.string : _hint.stringValue;
}

- (NSString *)when {
  return _when.isHiddenOrHasHiddenAncestor ? @"" : _when.stringValue;
}

@end
