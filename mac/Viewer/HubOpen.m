// The hub's window comes a pass of the main thread at a time, each well under what a person feels, and stays off screen
// until its first frame is whole: its init makes the window alone, the process's first costing most; a pass later the
// room, the sidebar with its list and the bar, off the window; a pass after that they go in and the window comes in; then
// what reached the hub meanwhile is done, in the order it came, and each page comes a pass of its own, as none is seen
// before a person goes to it. The window put in its own pass after its parts took no less: its parts are laid out and
// drawn as the pass that holds them ends, in or out of the screen's list.
#import "HubParts.h"
#import "List.h"
#import "Paths.h"
#import "Place.h"
#import "Settings.h"
#import "Words.h"

/// A window's three buttons stand above the sidebar's first line.
static const double kBelowLights = 46;

@implementation MVHub (Open)

- (void)openInPasses {
  __weak MVHub *weak = self;
  __block NSSplitViewController *parts;
  MVInPasses(@[^{
                 parts = [weak makeParts];
                 [weak listDevices];
               },
               ^{
                 [weak comeIn:parts];
                 parts = nil;
               },
               ^{
                 [weak open];
               },
               ^{
                 [weak connectPane];
               },
               ^{
                 [weak testsPane];
               },
               ^{
                 [weak clientsPane];
               },
               ^{
                 [weak helpPane];
               }]);
}

/// The parts in the window and the window in: the keys' monitor serves it then.
- (void)comeIn:(NSSplitViewController *)parts {
  [self holdParts:parts];
  // AppKit's choice is the first field, a caret blinking in Search on a window that has nothing for it yet
  _window.initialFirstResponder = _list.documentView;
  MVPresent(_window, _shows);
  __weak MVHub *weak = self;
  // a person typing keeps a tip away, and Esc puts one away: a hub kept behind for a test hears no keys
  if (_shows != MVShowBehind) [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                                                                    handler:^NSEvent *(NSEvent *event) {
                                                                      return [weak tipHeardKey:event] ? nil : event;
                                                                    }];
}

- (void)open {
  _opened = YES;
  NSArray<dispatch_block_t> *waited = _waiting;
  _waiting = nil;
  for (dispatch_block_t then in waited) then();
}

- (void)whenOpen:(dispatch_block_t)then {
  if (_opened) return then();
  [_waiting addObject:then];
}

- (BOOL)opened {
  return _opened;
}

/// The sidebar's head, the search and New, and its list, in the frame that stood from the start.
- (void)fillSidebar {
  NSView *view = _sidebarItem.viewController.view;
  _search = [NSSearchField new];
  _search.accessibilityLabel = MVWord(@"Search Devices");
  MVFieldHint(_search, _search.accessibilityLabel);
  _search.delegate = self;
  _new = [MVBarButton buttonWithImage:[NSImage new] target:self action:@selector(askNew:)];
  _new.bordered = NO;
  ((MVBarButton *)_new).answersPointer = YES;
  _new.identifier = @"new";
  _new.toolTip = MVWord(@"Add a device");
  _new.accessibilityLabel = _new.toolTip;
  MVInk *plus = [[MVInk alloc] initWithSymbol:@"plus" color:MVInkColor() size:16];
  plus.frame = NSMakeRect(0, 0, 24, 24);
  plus.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  [_new addSubview:plus];
  [_new.widthAnchor constraintEqualToConstant:24].active = YES;
  [_new.heightAnchor constraintEqualToConstant:24].active = YES;
  _list = [[MVList alloc] initWithFrame:NSZeroRect];
  [_list useSidebarStyle];
  __weak MVHub *weak = self;
  _list.onSelect = ^(MVRow *row) {
    [weak chose:row];
  };
  // the device behind the welcome is chosen already, and a click on it changes no choice
  _list.onClickChosen = ^(__unused MVRow *row) {
    [weak leaveWelcome];
  };
  [self makePlaceList];
  _list.onButton = ^(MVRow *row) {
    [weak rowPressed:row];
  };
  // each by the name of its twin in the menu bar, with its key there
  NSMenu *rowMenu = [[NSMenu alloc] initWithTitle:@"Device"];
  for (NSArray<NSString *> *one in @[@[@"Start", @"startClicked:", @"power"], @[@"Hand Back", @"handBackClicked:", @"takeOver"], @[@"Show Beside This One", @"besideClicked:", @"beside"], @[@"Open in New Window", @"openClicked:", @"openWindow"], @[@"Shut Down", @"shutDownClicked:", @"power"]]) {
    NSMenuItem *item = [rowMenu addItemWithTitle:MVWord(one[0]) action:NSSelectorFromString(one[1]) keyEquivalent:@{@"openWindow": @"n", @"takeOver": @"t"}[one[2]] ?: @""];
    item.keyEquivalentModifierMask = NSEventModifierFlagCommand | ([one[2] isEqual:@"takeOver"] ? NSEventModifierFlagControl : NSEventModifierFlagShift);
    item.identifier = one[2];
    item.target = self;
  }
  [rowMenu addItem:[self lighterItem:@selector(lighterClicked:)]];
  rowMenu.delegate = self;
  _list.rowMenu = rowMenu;
  NSStackView *top = [NSStackView stackViewWithViews:@[_search, _new]];
  top.spacing = 6;
  // a tip stands under the search, while one does
  _sideHead = MVPlaceColumn(@[top], 8);
  NSView *line = MVSeparator();
  for (NSView *part in @[_sideHead, _list, line, _placeList]) {
    part.translatesAutoresizingMaskIntoConstraints = NO;
    [view addSubview:part];
  }
  [NSLayoutConstraint activateConstraints:@[
    [_sideHead.topAnchor constraintEqualToAnchor:view.topAnchor
                                        constant:kBelowLights],
    [_sideHead.leadingAnchor constraintEqualToAnchor:view.leadingAnchor
                                            constant:12],
    [_sideHead.trailingAnchor constraintEqualToAnchor:view.trailingAnchor
                                             constant:-10],
    [_list.topAnchor constraintEqualToAnchor:_sideHead.bottomAnchor
                                    constant:8],
    [_list.leadingAnchor constraintEqualToAnchor:view.leadingAnchor],
    [_list.trailingAnchor constraintEqualToAnchor:view.trailingAnchor],
    [_list.bottomAnchor constraintEqualToAnchor:line.topAnchor],
    [line.leadingAnchor constraintEqualToAnchor:view.leadingAnchor
                                       constant:12],
    [line.trailingAnchor constraintEqualToAnchor:view.trailingAnchor
                                        constant:-12],
    [_placeList.topAnchor constraintEqualToAnchor:line.bottomAnchor],
    [_placeList.leadingAnchor constraintEqualToAnchor:view.leadingAnchor],
    [_placeList.trailingAnchor constraintEqualToAnchor:view.trailingAnchor],
    [_placeList.bottomAnchor constraintEqualToAnchor:view.bottomAnchor
                                            constant:-8],
  ]];
}

@end
