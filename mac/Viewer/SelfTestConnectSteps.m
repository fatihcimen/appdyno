// The names of a phone's steps, on Connect a Phone: all of them from the start, for the kind a person has, with no number
// that changes as the phone is heard, and the helper app's part only at its own step.
#import "HubParts.h"
#import "Inspector.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestPlaces.h"
#import "Words.h"

static NSDictionary *step(NSString *id, BOOL done) {
  return @{@"id": id,
           @"done": @(done),
           @"sees": @YES};
}

static void look(MVHub *hub, NSDictionary *guide) {
  [hub showClients:@{@"connect": guide}];
  MVPump(0.1);
}

/// The list as it stands: each step's name and its state.
static NSString *listed(MVHub *hub) {
  MVStepper *ticks = [hub.placeShown valueForKey:@"_ticks"];
  if (ticks.isHiddenOrHasHiddenAncestor) return @"";
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  for (NSString *item in [[ticks valueForKey:@"_drawn"] componentsSeparatedByString:@"|"]) [all addObject:[[[item componentsSeparatedByString:@"="] subarrayWithRange:NSMakeRange(0, 2)] componentsJoinedByString:@": "]];
  return [all componentsJoinedByString:@", "];
}

static BOOL shown(MVHub *hub, NSString *name) {
  NSView *view = MVFindControl(hub.placeShown, name);
  return view && !view.isHiddenOrHasHiddenAncestor;
}

void MVCheckConnectSteps(MVHub *hub) {
  [hub show:@{@"devices": @[]}];
  [hub goTo:@"Connect a Phone"];
  MVPump(0.2);
  NSArray *plans = @[@{@"hand": @"ios",
                       @"steps": @[step(@"trust", NO), step(@"developer-mode", NO)]},
                     @{@"hand": @"android",
                       @"steps": @[step(@"developer-options", NO), step(@"usb-debugging", NO), step(@"allow", NO)]}];
  NSDictionary *none = @{@"steps": @[],
                         @"ready": @NO,
                         @"plans": plans};
  look(hub, none);
  NSString *iphone = listed(hub);
  MVCheck(@"steps: before a phone is seen an iPhone's are listed, the cable first, and what comes after by its name", [iphone isEqual:@"Plug in your phone: now, Trust this Mac: later, Turn on Developer Mode: later"], iphone);
  BOOL ways = shown(hub, @"newSimulator") && shown(hub, @"newEmulator");
  BOOL chose = [MVClickControl(hub.room.window, MVFindControl(hub.placeShown, @"connect:android"), @"connect:android")[@"isIt"] boolValue];
  MVPump(0.1);
  look(hub, none);
  NSString *android = listed(hub);
  MVCheck(@"steps: Android's are a click away, and stay as the place looks again", chose && [android isEqual:@"Plug in your phone: now, Turn on Developer options: later, Turn on USB debugging: later, Allow USB debugging: later"], android);
  NSMutableDictionary *heard = [@{@"hand": @"ios",
                                  @"maker": @"apple",
                                  @"ready": @NO,
                                  @"steps": @[step(@"trust", NO), step(@"developer-mode", NO)]} mutableCopy];
  look(hub, heard);
  MVCheck(@"steps: a phone that comes ticks the cable, and its own kind's stand, with no choice of kind", [listed(hub) isEqual:@"Plug in your phone: done, Trust this Mac: now, Turn on Developer Mode: later"] && !shown(hub, @"connect:android"), listed(hub));
  MVCheck(@"steps: the ways to a device with no phone are offered while there is none, and leave as one is being set up", ways && !shown(hub, @"newSimulator"), nil);
  MVCheck(@"steps: the helper app's part waits for its own step", !shown(hub, @"run:runner"), nil);
  heard[@"serial"] = @"00008140-000A";
  heard[@"steps"] = @[step(@"trust", YES), step(@"developer-mode", YES), step(@"signing", NO)];
  look(hub, heard);
  MVCheck(@"steps: and stands at it, filled, with its Build", shown(hub, @"run:runner") && !((MVAccentButton *)MVFindControl(hub.placeShown, @"run:runner")).quiet, listed(hub));
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"steps: no step has a number that changes as the phone is heard", ![words containsString:@"Step "] && ![words containsString:MVWord(@"Get Started")], words);
  heard[@"steps"] = @[step(@"trust", YES), step(@"developer-mode", YES)];
  heard[@"ready"] = @YES;
  heard[@"drive"] = @"bare";
  look(hub, heard);
  look(hub, none);
  MVCheck(@"steps: the phone gone, the list is of the kind it was", [listed(hub) isEqual:iphone], listed(hub));
}
