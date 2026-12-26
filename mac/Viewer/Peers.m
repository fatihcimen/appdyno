// Window › the app's windows in other processes. The hub is a process, and each device's own window another: each says over
// the login session's notifications what its window's title already shows, its kind and its title, and the hub the names
// of its first eight devices in its sidebar's order, so that every Window menu lists them all and ⌘1 to ⌘8 reach the hub's
// devices from any of them. Any process of the session may post such a note: one is heard only in the scope of the app's
// defaults, from a live process of this app, its fields all of the kinds they should be; and all one may ask is that a
// window come forward, or that the hub choose one of its devices. Nothing else is done at a note's word.
#import "Peers.h"
#import "Defaults.h"
#import "Place.h"
#import <unistd.h>

static NSString *const kSaid = @"said", *const kAsk = @"ask", *const kGone = @"gone", *const kRaise = @"raise";
/// The Window menu's items of this file's, by their identifiers.
static NSString *const kOurs = @"windowList";
static const NSUInteger kNumbered = 8, kLongest = 300;

static NSNumber *_Nullable whole(id value) {
  return [value isKindOfClass:NSNumber.class] && [value integerValue] > 0 && [value integerValue] < INT32_MAX ? value : nil;
}

static BOOL plain(id value) {
  return [value isKindOfClass:NSString.class] && [value length] > 0 && [value length] <= kLongest;
}

/// What a window says of itself, as it should be, or nil.
static NSDictionary *_Nullable saidOf(NSDictionary *info, NSNumber *pid) {
  NSArray *devices = info[@"devices"] ?: @[];
  if (!plain(info[@"kind"]) || ![@[@"hub", @"device"] containsObject:info[@"kind"]] || !plain(info[@"title"])) return nil;
  if (![devices isKindOfClass:NSArray.class] || devices.count > kNumbered) return nil;
  for (id name in devices)
    if (!plain(name)) return nil;
  return @{@"pid": pid, @"kind": info[@"kind"], @"title": info[@"title"], @"devices": devices};
}

static NSString *cut(NSString *words) {
  return words.length > kLongest ? [words substringToIndex:[words rangeOfComposedCharacterSequenceAtIndex:kLongest - 1].location] : words;
}

@implementation MVPeers {
  NSString *_scope;
  NSMutableDictionary<NSNumber *, NSDictionary *> *_heard;
  NSMutableArray<NSNumber *> *_order;
  NSDictionary *_said;
  BOOL _listening, _test;
}

+ (MVPeers *)shared {
  static MVPeers *one;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    one = [[MVPeers alloc] initInScope:MVDefaultsDomain()];
    one->_test = NO;
  });
  return one;
}

- (instancetype)initInScope:(NSString *)scope {
  if ((self = [super init])) {
    _scope = [scope stringByAppendingString:@".windows."];
    _heard = [NSMutableDictionary dictionary];
    _order = [NSMutableArray array];
    _test = YES;
  }
  return self;
}

/// The app's own says nothing from a window a test keeps behind.
- (BOOL)quiet {
  return !_test && MVPlaceIsBehind();
}

- (void)post:(NSString *)deed info:(NSDictionary *)info {
  if (self.quiet) return;
  NSMutableDictionary *all = [info mutableCopy];
  all[@"pid"] = @(getpid());
  [NSDistributedNotificationCenter.defaultCenter postNotificationName:[_scope stringByAppendingString:deed] object:nil userInfo:all deliverImmediately:YES];
}

- (void)listen {
  if (_listening || self.quiet) return;
  _listening = YES;
  for (NSString *deed in @[kSaid, kAsk, kGone, kRaise])
    [NSDistributedNotificationCenter.defaultCenter addObserver:self selector:@selector(heard:) name:[_scope stringByAppendingString:deed] object:nil suspensionBehavior:NSNotificationSuspensionBehaviorDeliverImmediately];
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(leave) name:NSApplicationWillTerminateNotification object:nil];
  [self post:kAsk info:@{}];
}

- (void)leave {
  if (!_listening) return;
  [self post:kGone info:@{}];
  [NSDistributedNotificationCenter.defaultCenter removeObserver:self];
  [NSNotificationCenter.defaultCenter removeObserver:self];
  _listening = NO;
}

- (void)heard:(NSNotification *)note {
  if ([note.name hasPrefix:_scope]) [self hear:[note.name substringFromIndex:_scope.length] info:note.userInfo];
}

/// A live process of this app: by its bundle's id, or where it runs as a tool, as from npm, by its program's file.
- (BOOL)ours:(pid_t)pid {
  if (pid == getpid()) return _test;
  NSRunningApplication *them = [NSRunningApplication runningApplicationWithProcessIdentifier:pid], *us = NSRunningApplication.currentApplication;
  if (!them || them.terminated) return NO;
  if (us.bundleIdentifier.length) return [them.bundleIdentifier isEqual:us.bundleIdentifier];
  return us.executableURL && [them.executableURL.URLByStandardizingPath isEqual:us.executableURL.URLByStandardizingPath];
}

- (void)hear:(NSString *)deed info:(NSDictionary *)info {
  NSNumber *pid = [info isKindOfClass:NSDictionary.class] ? whole(info[@"pid"]) : nil;
  if (!pid || ![self ours:pid.intValue]) return;
  if ([deed isEqual:kAsk]) {
    if (_said) [self post:kSaid info:_said];
  } else if ([deed isEqual:kGone]) {
    [self forget:pid];
  } else if ([deed isEqual:kRaise]) {
    NSNumber *to = whole(info[@"to"]), *device = info[@"device"] ? whole(info[@"device"]) : @0;
    if (to.intValue != getpid() || !device || device.unsignedIntegerValue > kNumbered) return;
    if (self.onRaise) self.onRaise(device.integerValue);
  } else if ([deed isEqual:kSaid]) {
    NSDictionary *said = saidOf(info, pid);
    if (!said) return;
    if (!_heard[pid]) [_order addObject:pid];
    _heard[pid] = said;
  }
}

- (void)forget:(NSNumber *)pid {
  [_heard removeObjectForKey:pid];
  [_order removeObject:pid];
}

- (void)sayKind:(NSString *)kind title:(NSString *)title devices:(NSArray<NSString *> *)devices {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *name in devices)
    if (names.count < kNumbered && name.length) [names addObject:cut(name)];
  NSDictionary *said = @{@"kind": kind, @"title": cut(title.length ? title : @"appdyno"), @"devices": names};
  if ([said isEqual:_said]) return;
  _said = said;
  [self listen];
  [self post:kSaid info:said];
}

/// Those still running, by when they were first heard: one gone with no word is let go of as the menu is read.
- (NSArray<NSDictionary *> *)peers {
  NSMutableArray<NSDictionary *> *live = [NSMutableArray array];
  for (NSNumber *pid in _order.copy) {
    if ([self ours:pid.intValue]) [live addObject:_heard[pid]];
    else [self forget:pid];
  }
  return live;
}

- (nullable NSDictionary *)hub {
  for (NSDictionary *peer in self.peers)
    if ([peer[@"kind"] isEqual:@"hub"]) return peer;
  return nil;
}

- (void)raise:(NSDictionary *)peer device:(NSInteger)device {
  NSRunningApplication *app = [NSRunningApplication runningApplicationWithProcessIdentifier:[peer[@"pid"] intValue]];
  // macOS 14 brings forward only the app the one in front lets
  if (@available(macOS 14, *))
    if (app && app.processIdentifier != getpid()) [NSApp yieldActivationToApplication:app];
  [self post:kRaise info:device ? @{@"to": peer[@"pid"], @"device": @(device)} : @{@"to": peer[@"pid"]}];
}

#pragma mark - The Window menu

static NSMenuItem *listed(NSString *title, SEL action, MVPeers *target, NSString *name) {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:action keyEquivalent:@""];
  item.target = target;
  item.identifier = [kOurs stringByAppendingString:name];
  return item;
}

/// Read as it opens, and as a key is pressed that it may hold: the hub's devices, ⌘1 to ⌘8, then the app's other windows,
/// above AppKit's list of this process's own.
- (void)menuNeedsUpdate:(NSMenu *)menu {
  for (NSMenuItem *item in menu.itemArray.reverseObjectEnumerator)
    if ([item.identifier hasPrefix:kOurs]) [menu removeItem:item];
  NSArray<NSString *> *devices = self.numbered ? self.numbered.numberedNames : self.hub[@"devices"];
  if (!devices) devices = @[];
  NSArray<NSDictionary *> *peers = self.peers;
  if (!devices.count && !peers.count) return;
  NSMutableArray<NSMenuItem *> *items = [NSMutableArray arrayWithObject:NSMenuItem.separatorItem];
  items[0].identifier = [kOurs stringByAppendingString:@"Line"];
  [devices enumerateObjectsUsingBlock:^(NSString *name, NSUInteger at, __unused BOOL *stop) {
    NSMenuItem *item = listed(name, @selector(chooseDevice:), self, [NSString stringWithFormat:@"Device%lu", (unsigned long)at + 1]);
    item.keyEquivalent = [NSString stringWithFormat:@"%lu", (unsigned long)at + 1];
    item.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    item.tag = (NSInteger)at + 1;
    [items addObject:item];
  }];
  for (NSDictionary *peer in peers) {
    NSMenuItem *item = listed(peer[@"title"], @selector(raisePeer:), self, [peer[@"pid"] stringValue]);
    item.representedObject = peer[@"pid"];
    [items addObject:item];
  }
  NSInteger at = menu.numberOfItems;
  for (NSInteger i = 0; i < menu.numberOfItems; i++)
    // AppKit's own, each aimed at a window of this process
    if ([[menu itemAtIndex:i].target isKindOfClass:NSWindow.class]) {
      at = i > 0 && [menu itemAtIndex:i - 1].isSeparatorItem ? i - 1 : i;
      break;
    }
  for (NSMenuItem *item in items) [menu insertItem:item atIndex:at++];
}

- (void)chooseDevice:(NSMenuItem *)item {
  if (self.numbered) return [self.numbered chooseNumbered:item.tag];
  NSDictionary *hub = self.hub;
  if (hub) [self raise:hub device:item.tag];
}

- (void)raisePeer:(NSMenuItem *)item {
  NSDictionary *peer = _heard[item.representedObject];
  if (peer) [self raise:peer device:0];
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  if (item.action == @selector(raisePeer:)) return _heard[item.representedObject] && [self ours:[item.representedObject intValue]];
  return item.action != @selector(chooseDevice:) || self.numbered || self.hub;
}

@end
