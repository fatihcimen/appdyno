// The Views pane: the app's native views as `read_screen` `views` reads them, the call an agent makes, read by the parent
// as the pane shows and again each time the screen changes and stands still, and on Refresh; drawn in 3D from a picture of the screen; each as a row, and the one chosen
// whole with the constraints that place it, as the same call with a selector gives them. A Flutter app's own widgets,
// which the same call reads from its Dart VM service, follow as rows, each marked where the screen shows its words.
#import "ViewsPane.h"
#import "Place.h"
#import "Toast.h"
#import "Window.h"
#import "Words.h"

/// What kind of view a class is, by its name on either platform, as a symbol before its row: a tree of names alone reads
/// as a wall of words. The first that the name holds.
static NSString *const kKinds[][2] = {
    {@"Window", @"macwindow"},
    {@"TextField", @"character.cursor.ibeam"},
    {@"EditText", @"character.cursor.ibeam"},
    {@"Button", @"capsule"},
    {@"Label", @"textformat"},
    {@"Text", @"textformat"},
    {@"Image", @"photo"},
    {@"Switch", @"switch.2"},
    {@"Scroll", @"scroll"},
    {@"Table", @"list.bullet"},
    {@"Collection", @"square.grid.2x2"},
    {@"Recycler", @"list.bullet"},
    {@"List", @"list.bullet"},
};

static NSString *kindOf(NSString *cls) {
  for (size_t i = 0; i < sizeof kKinds / sizeof kKinds[0]; i++)
    if ([cls containsString:kKinds[i][0]]) return kKinds[i][1];
  return @"rectangle";
}

/// The picture's height, and the card of the view chosen.
// the list between them had room for two rows at the Inspector's height: the picture and the card give it some of theirs
static const CGFloat kSceneHigh = 236, kDetailHigh = 124;
/// The picture's size on the planes, past the picture's own: a view turned near, or zoomed in, keeps its detail.
static const CGFloat kPictureFits = 300;
/// How the views stand as the pane first shows them: turned a little, their layers apart, so that they read as layers.
static const double kFirstYaw = -28, kFirstPitch = 12, kFirstSpread = 0.5;

/// A class as a row says it: a generic's arguments, which run to hundreds of characters in SwiftUI's, left out, and its
/// package or module, as com.android.internal.policy.DecorView cut its own name off at the Inspector's width. The
/// row's help has it whole.
static NSString *shortClass(NSString *cls) {
  NSRange generic = [cls rangeOfString:@"<"];
  NSString *name = generic.location == NSNotFound ? cls : [cls substringToIndex:generic.location];
  // a Swift type private to its file reads as (FloatingBarHostingView in $1c568131c), after its module
  NSRange in = [name rangeOfString:@" in $"];
  if (in.location != NSNotFound) name = [name substringToIndex:in.location];
  name = [name componentsSeparatedByString:@"."].lastObject ?: name;
  name = [name stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"("]];
  return generic.location == NSNotFound ? name : [name stringByAppendingString:@"<…>"];
}

static NSString *figure(id value) {
  return MVFigure([value doubleValue], fmod([value doubleValue], 1) == 0 ? 0 : 1);
}

/// An Android view's id without its app's package, as dev.appdyno.fixture:id/fetch cut a row off at the Inspector's
/// width; the system's keep theirs, and the card of the view chosen has it whole.
static NSString *shortId(NSString *viewId) {
  NSRange in = [viewId rangeOfString:@":id/"];
  return in.location == NSNotFound || [viewId hasPrefix:@"android:"] ? viewId : [viewId substringFromIndex:NSMaxRange(in)];
}

/// A view's id, its words and its frame, on one line.
static NSString *aboutView(NSDictionary *v, BOOL whole) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  if ([v[@"id"] length]) [parts addObject:[@"#" stringByAppendingString:whole ? v[@"id"] : shortId(v[@"id"])]];
  NSString *words = [v[@"label"] length] ? v[@"label"] : v[@"text"];
  if (words.length) [parts addObject:[NSString stringWithFormat:@"“%@”", words]];
  NSDictionary *r = v[@"rect"];
  [parts addObject:[NSString stringWithFormat:@"%@,%@ %@×%@", figure(r[@"x"]), figure(r[@"y"]), figure(r[@"width"]), figure(r[@"height"])]];
  return [parts componentsJoinedByString:@"  "];
}

/// A Flutter widget's file and line, its words and the element that shows them, on one line.
static NSString *aboutWidget(NSDictionary *w) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  if ([w[@"source"] length]) [parts addObject:w[@"source"]];
  if ([w[@"text"] length]) [parts addObject:[NSString stringWithFormat:@"“%@”", w[@"text"]]];
  if ([w[@"ref"] length]) [parts addObject:w[@"ref"]];
  return [parts componentsJoinedByString:@"  "];
}

/// A widget's row by its index, which a view's row tells apart by its letter.
static NSString *const kWidgetKey = @"w";

@implementation MVViewsPane {
  /// What it read, and when: it reads again by itself as the screen changes, and a person sees it did.
  MVPaneHead *_head;
  NSTextField *_when;
  /// What the card says with no view chosen, in words, not the card's code.
  NSTextField *_hint;
  NSButton *_probe, *_copy;
  /// The picture, the list and the view chosen: shown only while there are views to show, else the pane says why.
  NSArray<NSView *> *_shown;
  /// The picture of the screen the views are cut from, as the parent saved it.
  NSString *_file;
  NSSlider *_spread;
  MVList *_list;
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
}

@synthesize onSend = _onSend, watching = _watching, head = _head;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _views = @[];
    _widgets = @[];
    // a refusal may say why and what to do: it is read whole, at the pane's width, in the band under the line
    _head = [[MVPaneHead alloc] initSaying:@"Shows the app's views once they are read" refresh:@"viewsRead" target:self action:@selector(readAgain:)];
    _when = MVPaneNote(@"");
    _when.hidden = YES;
    _probe = MVPlaceButton(@"Start With the View Probe", @"viewsProbe", self, @selector(probe:));
    _probe.toolTip = MVWord(@"Starts the app in front again with the view probe in it, which reads its views");
    _probe.hidden = YES;
    _scene = [[MVViewsScene alloc] initWithFrame:NSMakeRect(0, 0, 288, kSceneHigh)];
    [_scene.heightAnchor constraintEqualToConstant:kSceneHigh].active = YES;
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
    _copy.toolTip = MVWord(@"Copies the view chosen as the screen shows it, as take_screenshot ref gives an agent an element's");
    NSStackView *spreadRow = [NSStackView stackViewWithViews:@[MVText(@"Spread", MVStyleSub), _spread, _copy]];
    spreadRow.spacing = 8;
    [spreadRow setCustomSpacing:14 afterView:_spread];
    _list = [MVList new];
    _list.accessibilityLabel = MVWord(@"Views");
    [_list setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    _list.onSelect = ^(MVRow *row) {
      MVViewsPane *pane = weak;
      if ([row.key hasPrefix:kWidgetKey]) return [pane chooseWidget:[row.key substringFromIndex:kWidgetKey.length].integerValue];
      // a row chosen by a click on the picture is chosen already
      if (row && row.key.integerValue != pane.scene.chosen) [pane choose:row.key.integerValue];
    };
    NSView *card = nil;
    _text = MVReadText(@"viewsDetail", @"The view chosen", &card);
    [card.heightAnchor constraintEqualToConstant:kDetailHigh].active = YES;
    _hint = MVPaneNote(@"");
    _hint.alignment = NSTextAlignmentCenter;
    _hint.translatesAutoresizingMaskIntoConstraints = NO;
    [card addSubview:_hint];
    [NSLayoutConstraint activateConstraints:@[
      [_hint.centerXAnchor constraintEqualToAnchor:card.centerXAnchor],
      [_hint.centerYAnchor constraintEqualToAnchor:card.centerYAnchor],
      [_hint.widthAnchor constraintLessThanOrEqualToAnchor:card.widthAnchor
                                                  constant:-24],
    ]];
    _shown = @[MVCardInset(_scene, 2, 2), spreadRow, _list, card];
    MVPaneFill(self, [@[_head, _when, _probe] arrayByAddingObjectsFromArray:_shown], 10);
    [self showParts];
    [self showDetail];
  }
  return self;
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
  [_scene showViews:_views picture:nil];
  _list.rows = @[];
  [self showParts];
  [self showDetail];
}

/// The views read again, with a picture of the screen, as the screen changing reads them: for a change no picture shows.
- (void)readAgain:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"viewsRead"});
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
  if ([m[@"line"] isKindOfClass:NSString.class]) return [_head say:MVSentence(m[@"line"])];
  [self readAt:m[@"read"]];
  // a read by itself that found the views shown: when it read, and the screen as it is now, the view chosen kept
  if (!m[@"ok"] && !m[@"picked"]) return [self showPicture:m[@"picture"]];
  if (m[@"picked"]) {
    if ([m[@"picked"] integerValue] != _scene.chosen) return;
    _placed = m;
    return [self showDetail];
  }
  BOOL ok = [m[@"ok"] boolValue];
  _views = ok && [m[@"views"] isKindOfClass:NSArray.class] ? m[@"views"] : @[];
  _widgets = ok && [m[@"widgets"] isKindOfClass:NSArray.class] ? m[@"widgets"] : @[];
  _android = [m[@"platform"] isEqual:@"android"];
  NSDictionary *size = [m[@"screen"] isKindOfClass:NSDictionary.class] ? m[@"screen"] : nil;
  _given = CGSizeMake([size[@"w"] doubleValue], [size[@"h"] doubleValue]);
  _probe.hidden = ![m[@"probe"] boolValue];
  NSString *file = [m[@"picture"] isKindOfClass:NSString.class] ? m[@"picture"] : nil;
  _file = file;
  [self mark:-1];
  _placed = nil;
  // shown before it is given its views: a picture hidden as they came drew none once it showed
  [self showParts];
  // a read that comes once the pane has gone keeps no picture: the next show reads again
  [_scene showViews:_views picture:file && _watching ? MVPictureFitting(file, NSMakeSize(kPictureFits, kPictureFits), NULL) : nil];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  NSIndexSet *shown = MVViewsShown(_views);
  [shown enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    NSDictionary *v = self->_views[at];
    MVRow *row = [MVRow new];
    row.level = MVViewDepth(self->_views, at);
    row.title = shortClass([v[@"class"] description] ?: @"");
    row.symbol = kindOf(row.title);
    row.detail = aboutView(v, NO);
    row.help = [v[@"class"] description];
    row.key = @(at).stringValue;
    [rows addObject:row];
  }];
  NSString *count = @(rows.count).stringValue;
  if (_widgets.count) [rows addObject:[MVRow headerNamed:MVWord(@"Flutter widgets")]];
  [_widgets enumerateObjectsUsingBlock:^(NSDictionary *w, NSUInteger at, __unused BOOL *stop) {
    MVRow *row = [MVRow new];
    row.title = [w[@"type"] description] ?: @"";
    row.detail = aboutWidget(w);
    row.key = [kWidgetKey stringByAppendingString:@(at).stringValue];
    [rows addObject:row];
  }];
  _list.rows = rows;
  NSString *framework = [m[@"framework"] isKindOfClass:NSString.class] ? m[@"framework"] : nil;
  NSString *drawn = framework ? MVFormat(@"%@ views drawn, most by %@", @[count, framework]) : MVFormat(@"%@ views drawn", @[count]);
  if (_widgets.count) drawn = MVFormat(@"%@; %@ Flutter widgets of the app's own", @[drawn, @(_widgets.count).stringValue]);
  // why none were read, whole, under a line that says what the pane shows once they are
  [_head say:ok ? drawn : MVWord(@"Shows the app's views once they are read")];
  if (ok) [_head clear];
  else [_head tell:MVCapitalized(MVSentence([m[@"text"] description] ?: @"")) what:@"" tone:MVAnswerFailed];
  [self showParts];
  [self showDetail];
}

/// The views shown drawn from a picture taken anew, as words a view draws by itself changed: the view chosen stays.
- (void)showPicture:(id)file {
  if (![file isKindOfClass:NSString.class] || !_watching || !_views.count) return;
  _file = file;
  NSInteger chosen = _scene.chosen;
  [_scene showViews:_views picture:MVPictureFitting(file, NSMakeSize(kPictureFits, kPictureFits), NULL)];
  _scene.chosen = chosen;
}

/// When the views shown were read, on this Mac's clock: they are read again as the screen changes, with no button.
- (void)readAt:(id)read {
  if (![read isKindOfClass:NSNumber.class]) return;
  static NSDateFormatter *clock;
  if (!clock) {
    clock = [NSDateFormatter new];
    clock.timeStyle = NSDateFormatterMediumStyle;
    clock.dateStyle = NSDateFormatterNoStyle;
  }
  _when.stringValue = MVFormat(@"Read at %@, and again as the screen changes", @[[clock stringFromDate:[NSDate dateWithTimeIntervalSince1970:[read doubleValue] / 1000]]]);
  _when.hidden = !_views.count && !_widgets.count;
}

/// Empty cards say nothing: with no views read, the pane is its words alone.
- (void)showParts {
  BOOL any = _views.count || _widgets.count;
  for (NSView *part in _shown) part.hidden = !any;
  _when.hidden = !any || !_when.stringValue.length;
}

- (void)choose:(NSInteger)at {
  _scene.chosen = at;
  [_list selectKey:_scene.chosen >= 0 ? @(_scene.chosen).stringValue : nil];
  [_list showSelected];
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
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObjects:[w[@"type"] description] ?: @"", aboutWidget(w), nil];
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
  // its button is a picture alone, with no words to turn to Copied: said under the toolbar
  if ([board writeObjects:@[image]]) MVToast(self.window, MVWord(@"Copied"), nil, nil);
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
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObjects:[v[@"class"] description] ?: @"", aboutView(v, YES), nil];
  if (v[@"alpha"]) [lines addObject:MVFormat(@"Alpha %@", @[figure(v[@"alpha"])])];
  if ([v[@"controller"] length]) [lines addObject:MVFormat(@"Controller: %@", @[v[@"controller"]])];
  [lines addObject:@""];
  [lines addObject:MVWord(_android ? @"Layout parameters" : @"Constraints")];
  if (!_placed) [lines addObject:MVWord(_android ? @"Reading its layout parameters" : @"Reading its constraints")];
  else if (![_placed[@"ok"] boolValue]) [lines addObject:MVCapitalized(MVSentence([_placed[@"text"] description] ?: @""))];
  // a constraint is code, as an agent reads it; what says why there is none is said
  else
    for (id line in [_placed[@"constraints"] isKindOfClass:NSArray.class] ? _placed[@"constraints"] : @[]) [lines addObject:MVSentence([line description])];
  _text.string = [lines componentsJoinedByString:@"\n"];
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

- (NSArray<MVRow *> *)rows {
  return _list.rows;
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
