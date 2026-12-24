// An app dropped on a window: the file a drop holds, on a board of its own, installed on the device it was dropped on.
#import "Activity.h"
#import "AppsPane.h"
#import "HubParts.h"
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// A file a drop holds, on a board of its own: a test never touches the Mac's own pasteboard.
@interface MVTestDrop : NSObject
@property(nonatomic) NSPasteboard *draggingPasteboard;
@end
@implementation MVTestDrop
@end

static MVTestDrop *dropOf(NSString *path, NSMutableArray<NSPasteboard *> *boards) {
  MVTestDrop *drop = [MVTestDrop new];
  drop.draggingPasteboard = [NSPasteboard pasteboardWithUniqueName];
  [drop.draggingPasteboard writeObjects:@[[NSURL fileURLWithPath:path]]];
  [boards addObject:drop.draggingPasteboard];
  return drop;
}

/// Whether a colour stands around the device: one that goes fades to none.
static BOOL ringed(MVWindow *window) {
  CAShapeLayer *ring = [[window valueForKey:@"_frame"] valueForKey:@"_ring"];
  return !ring.hidden && ring.opacity > 0;
}

/// A device in the hub's room takes a drop as one in a window of its own does: an app, an .ipa and an .apk held over it
/// are taken, with its edge ringed, and a text file is not.
static void checkRoomDrop(NSMutableArray<NSPasteboard *> *boards) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[@{@"id": @"sim", @"serial": @"sim", @"kind": @"simulator", @"state": @"running", @"name": @"Test Sim", @"platform": @"ios", @"detail": @""}]}];
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  room.behind = YES;
  [room configure:@{@"title": @"sim",
                    @"look": @{@"controls": @[@"home"]}}];
  [room setPicture:CGSizeMake(1206, 2622)];
  MVPump(0.1);
  id<NSDraggingDestination> root = [room valueForKey:@"_root"];
  NSMutableArray<NSString *> *taken = [NSMutableArray array];
  for (NSString *path in @[@"/tmp/builds/Shop.app", @"/tmp/builds/Shop.ipa", @"/tmp/builds/Shop.apk"]) {
    BOOL takes = [root draggingEntered:(id<NSDraggingInfo>)dropOf(path, boards)] == NSDragOperationCopy;
    if (takes && ringed(room)) [taken addObject:path.pathExtension];
    [root draggingExited:(id<NSDraggingInfo>)dropOf(path, boards)];
  }
  // what a drop does there is said too, a colour alone being no word: a design compares
  [root draggingEntered:(id<NSDraggingInfo>)dropOf(@"/tmp/builds/Shop.apk", boards)];
  NSString *installs = room.line.stringValue;
  [root draggingEntered:(id<NSDraggingInfo>)dropOf(@"/tmp/designs/home.json", boards)];
  NSString *compares = room.line.stringValue;
  BOOL both = ringed(room);
  [root draggingExited:(id<NSDraggingInfo>)dropOf(@"/tmp/designs/home.json", boards)];
  MVCheck(@"drop: a package or a design held over the device says what letting go does, and the ring stands for both", [installs isEqual:@"Drop to install"] && [compares isEqual:@"Drop to compare"] && both && !ringed(room) && ![room.line.stringValue containsString:@"Drop"], [NSString stringWithFormat:@"%@ | %@ | %d", installs, compares, both]);
  BOOL text = [root draggingEntered:(id<NSDraggingInfo>)dropOf(@"/tmp/builds/notes.txt", boards)] != NSDragOperationNone || ringed(room);
  MVCheck(@"install: a device in the hub's room takes an app, an .ipa and an .apk held over it, its edge ringed, and no text file", taken.count == 3 && !text, taken.description);
  [room leave];
  [hub.room.window orderOut:nil];
}

/// A package dropped on the device, or on the Apps pane, goes to `manage_app install` by the pane, which opens and says how
/// it goes; one at a time, kept or fresh, and the builds found on this Mac in a menu, in a person's words.
void MVCheckInstall(MVWindow *window) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  NSMutableArray<NSPasteboard *> *boards = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"control"] || [message[@"op"] isEqual:@"app"]) [sent addObject:message];
  });
  [window showPane:MVPanePerf];
  id<NSDraggingDestination> root = [window valueForKey:@"_root"];
  MVTestDrop *apk = dropOf(@"/tmp/builds/Shop.apk", boards);
  NSDragOperation text = [root draggingEntered:(id<NSDraggingInfo>)dropOf(@"/tmp/builds/notes.txt", boards)];
  NSDragOperation taken = [root draggingEntered:(id<NSDraggingInfo>)apk];
  BOOL dropped = [root performDragOperation:(id<NSDraggingInfo>)apk];
  MVAppsPane *apps = window.inspector.apps;
  NSDictionary *install = sent.lastObject;
  MVCheck(@"install: a package dropped on the device goes to the op by the Apps pane, which opens, and a text file is no drop", text == NSDragOperationNone && taken == NSDragOperationCopy && dropped && window.inspector.chosen == MVPaneApps && [install[@"name"] isEqual:@"appInstall"] && [install[@"path"] isEqual:@"/tmp/builds/Shop.apk"] && ![install[@"fresh"] boolValue], sent.description);
  BOOL again = [(id<NSDraggingDestination>)apps performDragOperation:(id<NSDraggingInfo>)apk];
  NSString *first = apps.answer.said;
  [apps show:@{@"op": @"answer", @"name": @"apps", @"line": @"Reading which APKs this device takes"}];
  NSString *going = apps.answer.said;
  [apps show:@{@"op": @"answer",
               @"name": @"apps",
               @"ok": @YES,
               @"text": @"Installed Shop"}];
  MVCheck(@"install: one at a time, its progress, then what came of it, and the apps listed again", !again && [first isEqual:@"Installing Shop.apk"] && [going isEqual:@"Reading which APKs this device takes"] && [apps.answer.said isEqual:@"Installed Shop"] && [sent.lastObject[@"action"] isEqual:@"list"], [NSString stringWithFormat:@"%@ / %@ / %@", first, going, apps.answer.said]);
  ((NSButton *)[apps valueForKey:@"_fresh"]).state = NSControlStateValueOn;
  BOOL onPane = [(id<NSDraggingDestination>)apps performDragOperation:(id<NSDraggingInfo>)dropOf(@"/tmp/builds/Shop.ipa", boards)];
  install = sent.lastObject;
  MVTestTurkish(YES);
  [apps show:@{@"op": @"answer",
               @"name": @"apps",
               @"ok": @NO,
               @"text": @"This is a build for an iPhone, and this is a simulator.",
               @"hint": @"Build it for a simulator: in Xcode, choose a simulator as the destination. An .ipa is always for an iPhone."}];
  NSString *why = apps.answer.said;
  MVCheck(@"install: dropped on the pane, fresh as its box says, and a refusal said in Turkish with what to build", onPane && [install[@"path"] isEqual:@"/tmp/builds/Shop.ipa"] && [install[@"fresh"] boolValue] && [why isEqual:@"Bu bir iPhone derlemesi, bu cihaz ise bir simulator."] && [apps.answer.hint hasPrefix:@"Onu bir simulator için derleyin"], [NSString stringWithFormat:@"%@ | %@", why, apps.answer.hint]);
  [apps show:@{@"op": @"apps",
               @"builds": @[@{@"path": @"/d/Shop.app",
                              @"name": @"Shop.app",
                              @"kind": @"iOS simulator build",
                              @"age": @"3 minutes ago",
                              @"fits": @YES},
                            @{@"path": @"/g/app-debug.apk",
                              @"name": @"app-debug.apk",
                              @"kind": @"Android APK",
                              @"age": @"2 days ago",
                              @"fits": @NO}]}];
  NSArray<NSString *> *shown = apps.buildsShown;
  MVTestTurkish(NO);
  ((NSButton *)[apps valueForKey:@"_fresh"]).state = NSControlStateValueOff;
  NSPopUpButton *menu = [apps valueForKey:@"_builds"];
  [menu.menu.delegate menuNeedsUpdate:menu.menu];
  NSArray *want = @[@"Shop.app  ·  iOS simulator derlemesi  ·  3 dakika önce", @"Bu cihaz için değil", @"app-debug.apk  ·  Android APK'sı  ·  2 gün önce"];
  MVCheck(@"install: the builds found, those for this device first, by name, kind and age in Turkish, asked again as the menu opens", [[shown subarrayWithRange:NSMakeRange(1, shown.count - 1)] isEqual:want] && [sent.lastObject[@"name"] isEqual:@"appBuilds"], [shown componentsJoinedByString:@"|"]);
  // a window of its own, at the size it opens with: the drop opens its Inspector on the Apps pane, in sight
  MVWindow *own = [MVWindow new];
  own.behind = YES;
  [own configure:@{@"title": @"drop",
                   @"look": @{@"controls": @[@"home"]}}];
  [own setPicture:CGSizeMake(1206, 2622)];
  BOOL ownDropped = [(id<NSDraggingDestination>)[own valueForKey:@"_root"] performDragOperation:(id<NSDraggingInfo>)apk];
  [own.nsWindow layoutIfNeeded];
  MVAppsPane *seen = own.inspector.apps;
  NSRect inSight = [seen convertRect:seen.visibleRect toView:nil];
  MVCheck(@"install: a drop on a window of its own opens its Inspector on the Apps pane, in sight", ownDropped && own.inspecting && own.inspector.chosen == MVPaneApps && !seen.hiddenOrHasHiddenAncestor && NSWidth(inSight) > 200 && NSHeight(inSight) > 200, NSStringFromRect(inSight));
  [own.nsWindow orderOut:nil];
  checkRoomDrop(boards);
  MVTapEmits(nil);
  for (NSPasteboard *board in boards) [board releaseGlobally];
}
