// The first launch's welcome: kept behind with its hub, its three steps there from the start, each a real click that takes
// the hub where it says, and, for a person who asked for less motion, the end at once, with nothing that moves. In
// Turkish too, down to what VoiceOver says of a button.
#import "HubParts.h"
#import "SelfTest.h"
#import "Words.h"
#import <AVFoundation/AVFoundation.h>

NSURL *MVTestWelcomeMovie(NSString *fixtures) {
  NSString *movie = [fixtures.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"welcome.mov"];
  return movie && [NSFileManager.defaultManager fileExistsAtPath:movie] ? [NSURL fileURLWithPath:movie] : nil;
}

static BOOL stepsStand(NSWindow *welcome) {
  for (NSString *name in @[@"welcomeClients", @"welcomeDevice", @"welcomePhone"]) {
    NSButton *step = MVFindControl(welcome.contentView, name);
    if (!step || step.isHiddenOrHasHiddenAncestor) return NO;
  }
  return YES;
}

/// With its movie, as a hub's parent names one. Asked for less motion, it is the end: no player, the word lit whole, and
/// nothing animated. With motion the three things stand in the pass that opened it, before the movie is read, which is
/// off the main thread: its player comes later.
static void checkMovie(MVHub *hub, NSString *_Nullable fixtures) {
  NSString *still = @"welcome: asked for less motion it is the end at once, with no player and nothing that moves";
  NSString *moving = @"welcome: its three steps stand before its movie is read, which the main thread does not wait for";
  NSURL *movie = MVTestWelcomeMovie(fixtures);
  if (!movie) {
    for (NSString *name in @[still, moving]) MVSkip(name, @"no movie beside the fixtures");
    return;
  }
  MVWelcomeMovie(movie);
  MVHoldStill(YES);
  [hub openWelcome:nil];
  NSWindow *welcome = hub.welcomeWindow;
  id made = welcome.delegate;
  BOOL stood = stepsStand(welcome);
  CALayer *dragon = [made valueForKey:@"_dragon"];
  CAGradientLayer *sweep = [made valueForKey:@"_sweep"];
  NSView *steps = [made valueForKey:@"_steps"];
  // its still is the movie's last frame, which comes when it is read
  BOOL drawn = MVPumpUntil(10, ^BOOL {
    return dragon.contents != nil;
  });
  NSUInteger moved = sweep.animationKeys.count + steps.layer.animationKeys.count + [[made valueForKey:@"_glow"] animationKeys].count + [[made valueForKey:@"_dim"] animationKeys].count;
  BOOL ended = ![made valueForKey:@"_player"] && ![dragon isKindOfClass:AVPlayerLayer.class] && [sweep.locations isEqual:@[@0, @1, @1]] && steps.layer.opacity == 1;
  MVCheck(still, stood && ended && !moved, [NSString stringWithFormat:@"steps at once %d, the end %d, animations %lu, the dragon's still drawn %d", stood, ended, (unsigned long)moved, drawn]);
  [welcome close];
  MVPump(0.2);
  MVHoldStill(NO);
  [hub openWelcome:nil];
  welcome = hub.welcomeWindow;
  made = welcome.delegate;
  stood = stepsStand(welcome);
  BOOL waited = [made valueForKey:@"_player"] != nil;
  BOOL plays = MVPumpUntil(10, ^BOOL {
    return [made valueForKey:@"_player"] != nil;
  });
  MVCheck(moving, stood && !waited && plays, [NSString stringWithFormat:@"steps at once %d, a player in the opening pass %d, a player later %d", stood, waited, plays]);
  [welcome close];
  MVPump(0.2);
  MVWelcomeMovie(nil);
}

/// A step's button by a real click; what the hub shows after it, and whether the welcome closed.
static NSView *_Nullable clickStep(MVHub *hub, NSString *name) {
  [hub openWelcome:nil];
  MVPump(0.2);
  NSWindow *welcome = hub.welcomeWindow;
  NSDictionary *clicked = MVClickControl(welcome, MVFindControl(welcome.contentView, name), name);
  MVPump(0.3);
  MVCheck([NSString stringWithFormat:@"welcome: %@ is a real click on its button, which closes the welcome", name], [clicked[@"isIt"] boolValue] && !welcome.visible, clicked.description);
  return hub.placeShown;
}

void MVCheckWelcome(NSString *fixtures) {
  MVPlaceBehind(YES);
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[]}];
  MVPump(0.2);
  [hub openWelcome:nil];
  MVPump(0.2);
  MVOffscreenWindow *welcome = (MVOffscreenWindow *)hub.welcomeWindow;
  MVCheck(@"welcome: a hub kept behind keeps its welcome behind too", [welcome isKindOfClass:MVOffscreenWindow.class] && welcome.offscreen, nil);
  NSArray<NSString *> *steps = @[@"welcomeClients", @"welcomeDevice", @"welcomePhone"];
  NSMutableArray<NSString *> *shown = [NSMutableArray array];
  for (NSString *name in steps)
    if (!MVFindControl(welcome.contentView, name).isHiddenOrHasHiddenAncestor) [shown addObject:name];
  // no parent names this hub a movie: the word stands lit, and the three things under it
  MVCheck(@"welcome: with no movie its three steps stand at once", [shown isEqual:steps], shown.description);
  [welcome close];
  MVPump(0.2);
  MVCheck(@"welcome: AI Clients takes the hub to AI Clients", [clickStep(hub, @"welcomeClients") isKindOfClass:MVClientsPane.class], nil);
  MVCheck(@"welcome: Connect a Phone takes the hub to Connect a Phone", [clickStep(hub, @"welcomePhone") isKindOfClass:MVConnectPane.class], nil);
  NSDictionary *kinds = @{@"models": @[@{@"name": @"iPhone 17", @"id": @"m"}],
                          @"systems": @[@{@"name": @"iOS 27", @"id": @"s"}]};
  [hub show:@{@"devices": @[],
              @"choices": @{@"simulator": kinds}}];
  MVPump(0.2);
  clickStep(hub, @"welcomeDevice");
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !hub.room.window.attachedSheet; tries++) MVPump(0.05);
  NSWindow *sheet = hub.room.window.attachedSheet;
  MVCheck(@"welcome: where Xcode can make one, it asks for a new simulator", sheet != nil, nil);
  if (sheet) [hub.room.window endSheet:sheet];
  // asked for again in the pass that closes it: the closing one was shown, then dropped, and there was none
  [hub openWelcome:nil];
  MVPump(0.2);
  NSWindow *closed = hub.welcomeWindow;
  [closed close];
  [hub openWelcome:nil];
  MVPump(0.2);
  MVCheck(@"welcome: asked for again as it closes, a new one stands", hub.welcomeWindow && hub.welcomeWindow != closed && hub.welcomeWindow.visible, nil);
  [hub.welcomeWindow close];
  MVPump(0.2);
  MVTestTurkish(YES);
  [hub openWelcome:nil];
  MVPump(0.2);
  MVCheck(@"welcome: says its word in the Mac's language", [hub.welcomeWindow.title isEqual:@"Hoş geldiniz"], hub.welcomeWindow.title);
  NSString *help = MVFindControl(hub.welcomeWindow.contentView, @"welcomeClients").accessibilityHelp;
  MVCheck(@"welcome: a button says what it is for to VoiceOver, in the Mac's language", [help isEqual:@"Cihazlarınızı görebilsin ve yönetebilsin."], help);
  [hub.welcomeWindow close];
  MVTestTurkish(NO);
  MVPump(0.2);
  checkMovie(hub, fixtures);
  MVPump(0.2);
}
