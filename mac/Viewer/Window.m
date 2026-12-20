// The window: the device on a backdrop drawn from its own picture, full bleed, with glass floating over it: its status,
// its controls and the Inspector. The picture's view is exactly the device's screen, so its maths never hear of a frame.
#import "Choices.h"
#import "Defaults.h"
#import "Network.h"
#import "Place.h"
#import "SendPanel.h"
#import "Toast.h"
#import "WindowParts.h"
#import "Words.h"

// a new window takes at most this much of the screen
static const double kFitScreen = 0.85;
static const double kMargin = 24, kTop = 68, kBottom = 24, kInset = 10;
static const double kFirstFrameSeconds = 0.2;
/// A device folded or turned: its new shape fades in over the old, as a view's content changes.
static const double kShapeSeconds = 0.25;
static const CGSize kSmallest = {380, 420};
// it opens wide enough that a toolbar shows all it has; a person's zoom, or a drag, takes it narrower, down to its least,
// and the bar folds into its own menu
static const double kOpensWide = 780;

@implementation MVWindow {
  /// The network is read for what this window shows.
  BOOL _readsNetwork;
}

- (MVOffscreenWindow *)ownWindow {
  NSRect frame = NSMakeRect(80, 80, 440, 760);
  NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable | NSWindowStyleMaskFullSizeContentView;
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:frame styleMask:style backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  window.delegate = self;
  window.titlebarAppearsTransparent = YES;
  window.contentMinSize = kSmallest;
  return window;
}

- (instancetype)init {
  return [self initInRoom:nil];
}

- (instancetype)initInRoom:(nullable NSView *)room {
  if ((self = [super init])) {
    _hosted = room != nil;
    _window = room ? (MVOffscreenWindow *)room.window : [self ownWindow];
    MVRootView *root = [[MVRootView alloc] initWithFrame:room ? room.bounds : NSMakeRect(0, 0, 440, 760)];
    root.wantsLayer = YES;
    _backdrop = room ? ((MVRoomView *)room).backdrop : [[MVBackdrop alloc] initInView:root window:_window];
    _root = root;
    __weak MVWindow *held = self;
    root.onResize = ^{
      [held layoutPicture];
    };
    if (room) {
      root.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
      [room addSubview:root];
      _room = (MVRoomView *)room;
      // the hub's window is its own delegate: its being hidden is heard here only by the system's word for it
      [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(windowDidChangeOcclusionState:) name:NSWindowDidChangeOcclusionStateNotification object:_window];
      _slot = _room.slot;
    } else {
      [self splitAround:root];
    }
    _stage = [[NSView alloc] initWithFrame:root.bounds];
    // a layer from the start, which a change of shape fades in on
    _stage.wantsLayer = YES;
    [root addSubview:_stage];
    _frame = [[MVFrameView alloc] initWithFrame:NSZeroRect];
    _view = [[MVView alloc] initWithFrame:NSZeroRect];
    _view.menuTarget = self;
    _view.wantsLayer = YES;
    _view.layer.backgroundColor = NSColor.blackColor.CGColor;
    _frame.screen = _view;
    // as chosen for every window, and as a choice changes, from Settings or from another window's View menu
    _frame.showsFrame = MVFrameShown();
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(frameChosen:) name:MVChoicesChanged object:nil];
    [_stage addSubview:_frame];
    [_frame addSubview:_view];
    _view.onTouched = ^{
      [held useToolbar];
    };
    _view.onInput = ^{
      [held showState];
    };
    _layers = [[MVPictureLayers alloc] initInView:_view];
    _overlay = [[MVOverlay alloc] initInView:_view stage:_stage];
    _line = [MVStatusLine new];
    _line.onChange = ^{
      [held showState];
    };
    _inspector = [[MVInspector alloc] initWithFrame:NSZeroRect target:self];
    _inspector.of = root;
    __weak MVWindow *weak = self;
    _inspector.onPane = ^{
      [weak watchReadings];
      [weak watchElements];
      [weak keepInspector];
    };
    _inspector.onFlowClick = ^{
      [weak watchElements];
    };
    // an issue chosen is marked where it stands, as the element under the pointer is
    _inspector.onMark = ^(NSDictionary *rect) {
      [(MVView *)weak.screenView showMark:rect];
    };
    _inspector.onDesign = ^(NSDictionary *compared) {
      [weak showDesign:compared];
    };
    // its width from the start: a frame of none broke its cards' constraints, and AppKit's log of each held the window
    _hud = [[MVHud alloc] initWithFrame:NSMakeRect(0, 0, MVHudWidth, 0)];
    _hud.hidden = YES;
    [root addSubview:_hud];
    [self takeDrops];
  }
  return self;
}

/// Off its room, which stays for the next device.
- (void)leave {
  [_root removeFromSuperview];
  if (_room.holder == self) _room.holder = nil;
  [self letGoOfInspector];
  if (_window.toolbar == _toolbar) {
    _window.toolbar = _room.bare;
    _window.title = MVWord(@"Devices");
  }
  [self giveBackBar];
}

- (void)configure:(NSDictionary *)attach {
  _name = attach[@"title"] ?: @"appdyno";
  _root.stage = attach[@"stage"];
  _look = [attach[@"look"] isKindOfClass:NSDictionary.class] ? attach[@"look"] : @{};
  _kind = attach[@"source"][@"kind"];
  _view.controls = _look[@"controls"] ?: @[@"home", @"lock", @"volumeUp", @"volumeDown"];
  if (!_bar) {
    [self addControls];
    if (!_hosted) NSApp.mainMenu = MVMainMenu(_view.controls);
  }
  if (!_hosted) _window.poses = self.poses;
  _view.inputOn = ![attach[@"input"] isEqual:@NO];
  // a click once given stands: a reconnect does not take it back
  if (![attach[@"input"] isEqual:@"click"]) _view.armed = YES;
  // a restarted viewer keeps the zoom it had; a phone's picture size comes with its first frame
  if ([attach[@"zoom"] doubleValue] > 0) _zoom = [attach[@"zoom"] doubleValue];
  // one name everywhere: a room says what its sidebar says
  NSDictionary *row = _room.rowOf ? _room.rowOf(_root.stage ?: @"") : nil;
  _line.name = row[@"title"] ?: _look[@"name"] ?
                                               : _name;
  if (!_line.state) [self expectPicture];
  [self showState];
  [_window makeFirstResponder:_view];
  if (!_hosted) MVPresent(_window, MVShowOf([attach[@"focus"] boolValue], self.behind));
}

/// Everything laid out once, from the window's size: the device takes the room there is.
- (void)layoutPicture {
  _side = _room ? [_room sideOf:_root] : -1;
  NSRect all = _root.bounds;
  // what stands under a sidebar and an Inspector is the backdrop's
  NSEdgeInsets under = _root.safeAreaInsets;
  _stage.frame = NSMakeRect(under.left, 0, all.size.width - [self sideWidth] - under.left - under.right, all.size.height);
  _hud.frame = NSMakeRect(all.size.width - under.right - MVHudWidth - kInset, kInset, MVHudWidth, all.size.height - kTop - kInset);
  if (_picture.width <= 0) return;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  double margin = _frame.showsFrame ? kMargin : 0;
  // a design beside the device takes the stage's other half, and the compare bar the room under it
  double half = self.designBeside ? 2 : 1, below = kBottom + self.designRoom;
  CGSize room = CGSizeMake(_stage.frame.size.width / half - 2 * margin, all.size.height - kTop - below);
  CGSize body = [_frame bodyFor:_picture];
  double scale = MVFitScale(body, room);
  CGSize screen = CGSizeMake(_picture.width * scale, _picture.height * scale);
  CGSize drawn = [_frame bodyFor:screen];
  double bottom = below + (room.height - drawn.height) / 2;
  NSRect place = NSMakeRect(round((_stage.frame.size.width / half - drawn.width) / 2), round(bottom), drawn.width, drawn.height);
  [_frame layOutScreen:screen in:place];
  [self showSide];
  // a simulator's picture has its island in it and no notch, and an emulator's has what its device has
  BOOL drawsItsOwn = [_kind isEqual:@"pixels"] || ([_kind isEqual:@"surface"] && _frame.spec.cutout == MVCutoutIsland);
  CGSize portrait = screen.width > screen.height ? CGSizeMake(screen.height, screen.width) : screen;
  [_layers layOut:screen turns:_turns cutout:_frame.showsFrame && !drawsItsOwn ? MVCutoutRect(_frame.spec, portrait) : CGRectZero];
  [CATransaction commit];
  [self layOutDesign];
}

- (void)applySpec {
  NSDictionary *look = _look[@"frame"];
  _frame.spec = MVFrameSpecOf(look[@"model"], look[@"platform"], look[@"color"], _picture);
}

- (void)setPicture:(CGSize)size {
  if (size.width <= 0 || size.height <= 0 || CGSizeEqualToSize(size, _picture)) return;
  // the bezel stands at once, and the first frame comes up in it
  if (_picture.width <= 0) MVFade(_view.layer, 0, 1, kFirstFrameSeconds);
  else {
    // a picture of another shape is a device folded or turned, by an agent as well: the new one fades in over the old,
    // with no jump, and the Device pane's rows, shown, are read again, so that its fold row says the pose it now shows
    MVCrossfade(_stage.layer, kCATransition, kShapeSeconds);
    if (_inspector.open && _inspector.chosen == MVPaneDevice) [_inspector.device ask];
  }
  _picture = size;
  _view.picture = size;
  [_overlay pictureCame];
  [self applySpec];
  if (_zoom <= 0 && !self.behind && !_hosted) {
    // a test's run keeps no frame by the app's id
    if (!MVDefaultsAreATest()) _window.frameAutosaveName = _name;
    double saved = [MVDefaults() doubleForKey:[self zoomKey]];
    if (saved > 0) _zoom = saved;
    _zoomChosen = saved > 0;
  }
  if (_zoom <= 0) _zoom = [self fitZoom];
  [self setZoom:_zoom];
}

- (NSString *)zoomKey {
  return [@"zoom." stringByAppendingString:_name ?: @""];
}

/// What the numbers beside the device take of the room it has.
- (double)sideWidth {
  return _hudding ? MVHudWidth + kInset : 0;
}

- (BOOL)inspecting {
  return _slot.pane == _inspector && !_slot.item.collapsed;
}

/// The chrome that never scales, at a given zoom's device.
- (CGSize)windowSizeAt:(double)zoom {
  CGSize body = [_frame bodyFor:CGSizeMake(_picture.width * zoom, _picture.height * zoom)];
  double margin = _frame.showsFrame ? kMargin : 0;
  return CGSizeMake(MAX(body.width + 2 * margin, _zoomChosen ? kSmallest.width : kOpensWide) + [self sideWidth] + (self.inspecting ? _slot.width : 0), MAX(body.height + kTop + kBottom, kSmallest.height));
}

- (double)fitZoom {
  NSRect visible = (_window.screen ?: NSScreen.mainScreen).visibleFrame;
  CGSize body = [_frame bodyFor:_picture];
  CGSize room = CGSizeMake(visible.size.width * kFitScreen - 2 * kMargin, visible.size.height * kFitScreen - kTop - kBottom);
  return MVFitScale(body, room);
}

/// A window of its own takes the device's size; in a room the device takes the room's.
- (void)setZoom:(double)zoom {
  _zoom = zoom;
  if (_hosted) return [self layoutPicture];
  [_window setContentSize:[self windowSizeAt:zoom]];
  [self placeBeside];
  [self layoutPicture];
  [self sayZoom];
}

- (void)sayZoom {
  MVEmitFrom(_view, @{@"op": @"zoom", @"scale": @(_zoom)});
  if (!self.behind) [MVDefaults() setDouble:_zoom forKey:[self zoomKey]];
}

- (void)setTurns:(int)turns {
  _turns = turns;
  [self layoutPicture];
}

- (void)windowDidResize:(NSNotification *)notification {
  [_slot fitWindow:_window.frame.size.width least:kSmallest.width + _slot.width];
  [self layoutPicture];
}

- (void)windowDidEndLiveResize:(NSNotification *)notification {
  if (_picture.width <= 0 || _hosted) return;
  _zoom = _view.bounds.size.width / _picture.width;
  _zoomChosen = YES;
  [self sayZoom];
}

- (BOOL)showImage:(CVImageBufferRef)image {
  [self followImage:image];
  return [self takeImage:image];
}

- (BOOL)takeImage:(CVImageBufferRef)image {
  BOOL shown = [_layers showImage:image];
  bool stale = atomic_exchange(&_stale, false), awaited = atomic_exchange(&_awaited, false);
  if (stale || awaited) dispatch_async(dispatch_get_main_queue(), ^{ [self pictureCame]; });
  return shown;
}

- (void)followImage:(CVImageBufferRef)image {
  [_backdrop followImage:image side:_side];
}

- (void)setStatus:(NSDictionary *)message {
  NSString *state = message[@"state"];
  BOOL live = [state isEqual:@"live"];
  _line.state = live ? @"Live" : message[@"title"] ?
                                                   : state;
  _line.live = live;
  _line.stuck = [state isEqual:@"waiting"] || [state isEqual:@"stopped"];
  _line.need = live ? nil : message[@"need"];
  [self showState];
  [_layers setDimmed:!live || atomic_load(&_stale)];
  [_overlay showState:live ? nil : state title:message[@"title"] fix:message[@"fix"] need:_line.need];
}

- (void)setDriving:(BOOL)driving tool:(NSString *)tool client:(nullable NSString *)client {
  _line.tool = driving ? tool : nil;
  _line.client = driving ? client : nil;
  [self showState];
}

- (void)sayNote:(NSString *)note {
  [_line say:note];
}

- (void)sayResult:(NSDictionary *)message {
  // a device kept out of sight shares the hub's window with the one that stands: its result is no toast over that one
  if (self.outOfRoom) return [self sayNote:[message[@"text"] description] ?: @""];
  // said whole and in the Mac's language: in the capsule it was cut at its first colon, and gone in 4 s
  NSString *words = MVCapitalized(MVSentence([message[@"text"] description] ?: @"")), *file = message[@"file"];
  if ([file isKindOfClass:NSString.class] && file.length) MVToastSaved(_window, words, file);
  else MVToast(_window, words, nil, nil);
}

- (void)raise {
  if (!_hosted) MVPresent(_window, MVShowOf(NO, self.behind));
}

- (void)toggleInspector {
  double zoom = _zoom;
  [self openInspector:!self.inspecting];
  [self keepInspector];
  [self setZoom:zoom > 0 ? zoom : 1];
}

- (void)showPane:(NSInteger)pane {
  if (MVSendsFrom(pane)) return [_inspector.send show:pane focus:NO];
  if (!self.inspecting) [self openInspector:YES];
  [_inspector showPane:pane];
}

/// A source runs only while something shows it: what it reads costs the device.
- (void)watchReadings {
  _inspector.open = self.inspecting;
  // nothing is read for a window no one can see, hidden, minimized or covered: a reading costs the device and this Mac.
  // One kept behind for a test is seen by its test
  BOOL seen = self.behind || (_window.occlusionState & NSWindowOcclusionStateVisible);
  BOOL wanted = seen && (_hudding || (self.inspecting && _inspector.readings));
  // the network's figure is the numbers' beside the device alone, and on a simulator its reader costs this Mac most
  BOOL network = wanted && _hudding;
  if (wanted == _reading && network == _readsNetwork) return;
  _reading = wanted;
  _readsNetwork = network;
  MVEmitFrom(_view, @{@"op": @"perfWatch", @"on": @(wanted), @"network": @(network)});
}

/// In a room the numbers are the Inspector's, on Performance; a window of its own has them beside the device too.
- (void)toggleHud {
  if (_hosted) return self.inspecting && _inspector.readings ? [self toggleInspector] : [self showPane:MVPanePerf];
  _hudding = !_hudding;
  MVShowPane(_hud, _hudding);
  [self watchReadings];
  [self setZoom:_zoom > 0 ? _zoom : 1];
}

/// A request for a person: words over the picture, and orange around it until it is answered.
- (void)askPerson:(NSDictionary *)message {
  _waitingForPerson = message[@"id"] != nil;
  if (_waitingForPerson) [_overlay showBanner:message];
  else [_overlay hideBanner];
  // an agent's own reason as it came; what a device waits for in the window's language
  _line.waitsFor = !_waitingForPerson ? nil : message[@"text"] ? MVSentence(message[@"text"])
                                                               : MVWord(@"A person is needed");
  [self showState];
}

- (void)addActivity:(NSDictionary *)call {
  [_inspector addActivity:call];
}

- (void)showApps:(NSDictionary *)message {
  [_inspector showApps:message];
}

- (BOOL)recording {
  return _recording;
}

/// The toolbar's record button says a movie is being made.
- (void)setRecording:(BOOL)on {
  [_bar paint:@"record" symbol:on ? @"stop.circle.fill" : @"record.circle" color:on ? MVRed() : MVInkColor()];
  [_bar buttonNamed:@"record"].accessibilityLabel = MVWord(on ? @"Stop Recording" : @"Record Screen");
  _recording = on;
  _line.recording = on;
  [self showState];
}

- (void)setFrameShown:(BOOL)shown {
  MVSetChoice(MVFrameShownKey, @(shown));
  [self frameChosen:nil];
}

- (void)frameChosen:(nullable NSNotification *)note {
  // the key a change came by is the note's object, from another process too: an equal string, not the same one
  if (note && ![note.object isEqual:MVFrameShownKey]) return;
  BOOL shown = MVFrameShown();
  if (_frame.showsFrame == shown) return;
  _frame.showsFrame = shown;
  [self setZoom:_zoom > 0 ? _zoom : 1];
}

- (NSWindow *)nsWindow {
  return _window;
}

- (NSView *)screenView {
  return _view;
}

- (MVStatusLine *)line {
  return _line;
}

- (MVToolbar *)bar {
  return _bar;
}

- (NSDictionary *)look {
  return _look;
}

- (void)windowDidChangeOcclusionState:(NSNotification *)notification {
  [self watchReadings];
  if (self.onHidden) self.onHidden(!(_window.occlusionState & NSWindowOcclusionStateVisible));
}

/// A capture the window started ends with it: asked first where it holds a rule or a speed the window did not set.
- (BOOL)windowShouldClose:(NSWindow *)sender {
  // a pane never shown started nothing here to ask about: the parent ends what runs as the window goes
  MVNetworkPane *network = ((MVNetworkSide *)[_inspector madePane:MVPaneNetwork]).pane;
  return !network || [network closes];
}

- (void)windowWillClose:(NSNotification *)notification {
  MVEndRecordings();
  MVEmit(@{@"op": @"closed"});
  exit(0);
}

@end
