// A request of the Network window in a window of its own, for reading it beside another: its card whole, as the card
// beside the list has it, its title the request's method and path. It is asked for whole as it opens, and again as real
// values show or hide; what the parent tells of it comes to it by the request's id; its deeds are the pane's, on it. It
// closes as the list becomes another's: a HAR opened or closed, a capture begun again, the device gone.
#import "Choices.h"
#import "NetworkColumns.h"
#import "NetworkEditor.h"
#import "NetworkMark.h"
#import "NetworkPane.h"
#import "NetworkRuns.h"
#import "Place.h"
#import "Present.h"
#import "Words.h"

static const double kWide = 640, kTall = 720, kLeastWide = 480, kLeastTall = 420, kCascade = 24;

@interface MVNetworkRequestWindow : NSObject <NSWindowDelegate, NSMenuDelegate, NSMenuItemValidation>
@property(nonatomic, readonly) MVOffscreenWindow *window;
@property(nonatomic, readonly) MVNetworkDetailView *card;
@property(nonatomic, copy) NSString *key;
@property(nonatomic, copy) NSDictionary *entry;
/// The request as the list last had it, its secrets hidden: what stands once real values are off.
@property(nonatomic, copy) NSDictionary *listed;
/// What its messages were last asked for with, as the pane's own card keeps it.
@property(nonatomic, copy, nullable) NSString *messagesAsked;
/// The pause its parts were last asked for in, to edit.
@property(nonatomic, copy, nullable) NSString *heldAsked;
@property(nonatomic, weak) MVNetworkPane *pane;
@end

@implementation MVNetworkRequestWindow

- (instancetype)initWithPane:(MVNetworkPane *)pane key:(NSString *)key entry:(NSDictionary *)entry {
  if ((self = [super init])) {
    _pane = pane;
    _key = [key copy];
    _card = [MVNetworkDetailView new];
    __weak MVNetworkRequestWindow *weak = self;
    _card.onAct = ^(NSString *name) {
      [weak act:name];
    };
    _card.onValue = ^(NSString *name, NSString *said) {
      MVNetworkRequestWindow *own = weak;
      [own.pane act:name value:said on:own.key];
    };
    _card.onField = ^(NSString *name, NSDictionary<NSString *, NSString *> *field) {
      [weak.pane act:name field:field];
    };
    _card.onHeld = ^(NSDictionary *control) {
      [weak.pane heldSent:control];
    };
    _card.whyOff = ^NSString *(NSString *name) {
      MVNetworkRequestWindow *own = weak;
      return [name isEqual:@"networkRequestWindow"] || !own.pane ? @"Already open in this window" : [own.pane whyOff:name on:own.key];
    };
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
    _window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, kWide, kTall) styleMask:style backing:NSBackingStoreBuffered defer:YES];
    _window.releasedWhenClosed = NO;
    _window.contentMinSize = NSMakeSize(kLeastWide, kLeastTall);
    _window.tabbingMode = NSWindowTabbingModeDisallowed;
    _window.backgroundColor = MVPageColor();
    MVTitleInBar(_window);
    _window.identifier = [@"appdynoRequest:" stringByAppendingString:key];
    _window.delegate = self;
    NSView *root = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, kWide, kTall)];
    _card.translatesAutoresizingMaskIntoConstraints = NO;
    [root addSubview:_card];
    [NSLayoutConstraint activateConstraints:@[
      [_card.topAnchor constraintEqualToAnchor:root.topAnchor],
      [_card.bottomAnchor constraintEqualToAnchor:root.bottomAnchor],
      [_card.leadingAnchor constraintEqualToAnchor:root.leadingAnchor],
      [_card.trailingAnchor constraintEqualToAnchor:root.trailingAnchor],
    ]];
    _window.contentView = root;
    self.entry = self.listed = entry;
  }
  return self;
}

/// Its card and its title from the request as the list or its parts have it: its method and path, its host beneath.
- (void)setEntry:(NSDictionary *)entry {
  NSMutableDictionary *e = [entry mutableCopy];
  e[@"id"] = _key;
  e[@"pinned"] = @([_pane holds:@[_key]]);
  e[@"mark"] = [_pane markOf:_key];
  _entry = e;
  NSURL *url = [NSURL URLWithString:MVNetworkPlain(e[@"url"])];
  _window.title = url.host ? [NSString stringWithFormat:@"%@ %@", [e[@"method"] ?: @"GET" description].uppercaseString, url.path.length ? url.path : @"/"] : MVNetworkRow(e, 0).title;
  _window.subtitle = url.host ?: @"";
}

- (void)act:(NSString *)name {
  if ([name isEqual:@"networkMessages"]) return [self follow];
  if ([name isEqual:@"networkReal"]) return [_pane choose:name];
  if ([name isEqual:@"networkCompare"]) return [_card openChanges];
  [_pane act:name on:_key in:_window];
}

/// A socket's messages, asked of the op while its tab shows, as the card beside the list asks for them.
- (void)follow {
  NSDictionary *counted = [_entry[@"messages"] isKindOfClass:NSDictionary.class] ? _entry[@"messages"] : @{};
  NSString *words = _card.messageWords, *asked = [NSString stringWithFormat:@"%@ %@ %@", counted[@"in"], counted[@"out"], words];
  if (!_pane.holdsMessages || ![_entry[@"kind"] isKindOfClass:NSString.class] || ![_card.tab isEqual:@"networkMessages"] || [asked isEqual:_messagesAsked]) return;
  _messagesAsked = asked;
  NSMutableDictionary *m = [@{@"op": @"control", @"name": @"networkMessages", @"id": @(_key.integerValue)} mutableCopy];
  if (words.length) m[@"words"] = words;
  MVPaneSend(_pane, m);
}

/// Its parts to edit while it is paused, asked for once a pause: the card beside the list asks for the one chosen there
/// alone.
- (void)askHeld {
  NSString *held = MVHoldIdentity(_entry);
  BOOL ask = held && ![held isEqual:_heldAsked];
  _heldAsked = [held copy];
  if (ask) [_pane heldSent:@{@"op": @"control", @"name": @"networkHeld", @"id": @(_key.integerValue)}];
}

/// The menu bar's Network menu acts on this request while its window is key; File's items are the pane's.
- (void)windowDidBecomeKey:(NSNotification *)note {
  MVNetworkMenuJoin(NSApp.mainMenu, self);
}

- (void)windowDidResignKey:(NSNotification *)note {
  MVNetworkMenuLeave(NSApp.mainMenu);
}

- (void)deedChosen:(NSMenuItem *)item {
  [self act:item.identifier];
}

- (void)findChosen:(NSMenuItem *)item {
  [_card find:item.tag];
}

- (void)tabStepped:(NSMenuItem *)item {
  [_card stepTab:item.tag];
}

- (void)fileChosen:(NSMenuItem *)item {
  [_pane choose:item.identifier];
}

- (void)openDocument:(id)sender {
  [_pane pickHarOn:_window];
}

/// The Network menu's items for the whole capture: the pane's own.
- (void)menuChosen:(NSMenuItem *)item {
  [_pane choose:item.identifier];
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  if (item.action == @selector(findChosen:)) return [_card finds:item.tag];
  if (item.action == @selector(tabStepped:)) return _card.tabs;
  if (MVNetworkMarkChosen(item.identifier)) MVNetworkMarkState(item, _entry[@"mark"]);
  if (MVNetworkMarkChosen(item.identifier)) return !_card.whyOff(item.identifier);
  if (![MVNetworkDeedNames() containsObject:item.identifier]) return [_pane validateMenuItem:item];
  BOOL valid = MVNetworkDeedValid(item, _card.whyOff(item.identifier), _pane.real);
  if ([item.identifier isEqual:@"networkPin"] && [_entry[@"pinned"] boolValue]) item.title = MVWord(@"Unpin");
  return valid;
}

- (void)menuNeedsUpdate:(NSMenu *)menu {
  [_pane menuNeedsUpdate:menu];
}

/// Let go of once its window has closed, not while it closes.
- (void)windowWillClose:(NSNotification *)note {
  MVNetworkPane *pane = _pane;
  NSString *key = _key;
  dispatch_async(dispatch_get_main_queue(), ^{
    [pane requestClosed:key];
  });
}

@end

@implementation MVNetworkPane (Requests)

- (void)repeatSome:(NSDictionary *)entry at:(NSView *)view {
  if (!_runs) {
    _runs = [[MVNetworkRuns alloc] init];
    __weak MVNetworkPane *weak = self;
    _runs.onSend = ^(NSDictionary *control) {
      MVPaneSend(weak, control);
    };
    _runs.onChoose = ^(NSString *key) {
      if ([weak entryOf:key]) [weak chooseRequest:key];
    };
  }
  [_runs openOn:entry at:view];
}

- (void)openRequest:(NSString *)key {
  MVNetworkRequestWindow *open = _windows[key];
  NSDictionary *e = [self entryOf:key];
  if (!open && e) {
    NSMutableDictionary *first = [e mutableCopy];
    first[@"came"] = MVNetworkCame(e, _acts);
    open = [[MVNetworkRequestWindow alloc] initWithPane:self key:key entry:first];
    _windows[key] = open;
    [self dress:open.card];
    // on the tab it was read at beside the list, and another on the one a person was at
    NSString *tab = [key isEqual:_list.selected.key] ? _detailView.tab : _detailView.lastTab;
    if (tab.length) open.card.tab = tab;
    [self setOut:open.card key:key entry:open.entry];
    [open.card showEntry:open.entry reading:_keeps];
    if (_keeps) [self askWhole:key];
    [open askHeld];
    // each a step down from the window it was opened from, or from the one opened before it
    NSWindow *from = _home.isVisible ? _home : nil;
    if (from) [open.window cascadeTopLeftFromPoint:NSMakePoint(NSMinX(from.frame) + kCascade * (CGFloat)_windows.count, NSMaxY(from.frame) - kCascade * (CGFloat)_windows.count)];
  }
  if (!open) return;
  MVPresent(open.window, MVPlaceIsBehind() ? MVShowBehind : MVShowFocused);
  // one brought back, from the Dock or from behind, shows a text size chosen meanwhile in its first frame
  MVTakeTextSizesNow(open.window.contentView);
}

- (void)tellRequests:(NSDictionary *)m {
  NSDictionary *detail = [m[@"detail"] isKindOfClass:NSDictionary.class] ? m[@"detail"] : nil;
  NSString *told = [(detail ?: m[@"messages"] ?
                           : m[@"held"]       ?
                                              : m[@"repeat"])[@"id"] description];
  MVNetworkRequestWindow *open = told ? _windows[told] : nil;
  // the card beside the list hears of the request it asked for, and of what it shows
  if (detail && [told isEqual:_askedKey]) {
    _wholeKey = told;
    _parts = [detail[@"request"] isKindOfClass:NSDictionary.class] ? detail : nil;
    [self showDetail:_list.selected.key];
  }
  if (detail && open && [detail[@"request"] isKindOfClass:NSDictionary.class]) {
    open.entry = detail[@"request"];
    [open.card showParts:detail];
  }
  NSMutableArray<MVNetworkDetailView *> *cards = [NSMutableArray array];
  if (_detailView) [cards addObject:_detailView];
  if (open) [cards addObject:open.card];
  // each card hears only what is of the request it shows
  for (MVNetworkDetailView *card in cards) {
    if ([m[@"messages"] isKindOfClass:NSDictionary.class]) [card showMessages:m[@"messages"]];
    if ([m[@"held"] isKindOfClass:NSDictionary.class]) [card showHeld:m[@"held"]];
    if ([m[@"repeat"] isKindOfClass:NSDictionary.class]) [card showRepeat:m[@"repeat"]];
  }
  // of two requests, which any of the windows may show
  if (![m[@"compare"] isKindOfClass:NSDictionary.class]) return;
  [_detailView showCompare:m[@"compare"]];
  for (MVNetworkRequestWindow *each in _windows.allValues) [each.card showCompare:m[@"compare"]];
}

- (BOOL)editorAnswered:(NSDictionary *)answer {
  BOOL taken = [_detailView editorAnswered:answer];
  for (MVNetworkRequestWindow *open in _windows.allValues) taken = [open.card editorAnswered:answer] || taken;
  return taken;
}

- (void)followRequests {
  for (MVNetworkRequestWindow *open in _windows.allValues) {
    NSDictionary *e = [self entryOf:open.key];
    [self dress:open.card];
    // one the list has let go stays as it was last read, less what a capture that ended took with it
    if (!e) {
      [open.card showEntry:open.entry reading:_keeps];
      continue;
    }
    if (_keeps && [open.entry[@"inFlight"] boolValue] && ![e[@"inFlight"] boolValue]) [self askWhole:open.key];
    NSMutableDictionary *next = [e mutableCopy];
    next[@"came"] = MVNetworkCame(e, _acts);
    open.listed = next;
    // what the list hides of its address, its parts gave
    if (_real) next[@"url"] = open.entry[@"url"] ?: e[@"url"];
    open.entry = next;
    [self setOut:open.card key:open.key entry:open.entry];
    [open.card showEntry:open.entry reading:_keeps];
    [open askHeld];
    [open follow];
  }
}

- (void)askRequests {
  // as Show Real Values turns, a paused one's parts are asked for again too, as the list next tells of it
  for (MVNetworkRequestWindow *open in _windows.allValues) open.heldAsked = nil;
  if (!_keeps) return;
  for (NSString *key in _windows) [self askWhole:key];
}

/// Real values go from every card at once, as they are turned off or as the capture they showed in ends: what was kept is
/// asked for again, hidden. One the list has let go may have no answer: it stands as the list last had it.
- (void)hideReal {
  self.real = NO;
  [_detailView forgetParts];
  for (MVNetworkRequestWindow *open in _windows.allValues) {
    [open.card forgetParts];
    open.entry = open.listed;
  }
  [self askRequests];
}

- (void)closeRequests {
  NSArray<MVNetworkRequestWindow *> *all = _windows.allValues;
  [_windows removeAllObjects];
  for (MVNetworkRequestWindow *open in all) {
    open.window.delegate = nil;
    [open.window close];
  }
}

- (void)requestClosed:(NSString *)key {
  [_windows removeObjectForKey:key];
}

- (nullable NSDictionary *)openedEntry:(nullable NSString *)key {
  return key ? _windows[key].entry : nil;
}

- (NSString *)addressShown:(nullable NSString *)key {
  NSDictionary *whole = [key isEqual:_wholeKey] ? _parts[@"request"] : nil, *open = [self openedEntry:key];
  return [((_real ? whole ?: open : nil) ?: [self entryOf:key] ?
                                                               : open)[@"url"] description]
             ?: @"";
}

- (NSDictionary<NSString *, NSWindow *> *)requestWindows {
  NSMutableDictionary<NSString *, NSWindow *> *all = [NSMutableDictionary dictionary];
  for (NSString *key in _windows) all[key] = _windows[key].window;
  return all;
}

@end
