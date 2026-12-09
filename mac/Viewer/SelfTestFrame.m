// The maths of a window, with no window: frames, zoom, the controls' table, gestures and composed text.
#import "HubParts.h"
#import "SelfTest.h"
#import "Wait.h"
#import "Window.h"
#import "WindowParts.h"
#import "Words.h"

static BOOL near(double a, double b) {
  return fabs(a - b) < 0.01;
}

static void checkTable(void) {
  CGSize tall = CGSizeMake(1206, 2622);
  MVFrameSpec pro = MVFrameSpecOf(@"iPhone 17 Pro", @"ios", nil, tall);
  MVCheck(@"frame: an iPhone 17 Pro's corners and island", near(pro.radius, 62) && pro.cutout == MVCutoutIsland, nil);
  MVCheck(@"frame: Actual Size is the device's points", near(pro.points, 402), nil);
  MVFrameSpec older = MVFrameSpecOf(@"iPhone 13 Pro Max", @"ios", @"#1f4e79", CGSizeMake(1284, 2778));
  MVCheck(@"frame: a notch, and a colour where it is known", older.cutout == MVCutoutNotch && near(older.radius, 53.33) && older.color == 0x1f4e79, nil);
  MVFrameSpec compact = MVFrameSpecOf(@"iPhone SE (3rd generation)", @"ios", nil, CGSizeMake(750, 1334));
  MVCheck(@"frame: a Home button makes a chin and square corners", compact.chin > 0 && compact.radius == 0 && compact.cutout == MVCutoutHomeButton, nil);
  MVFrameSpec tablet = MVFrameSpecOf(@"iPad Pro 11-inch (M5)", @"ios", nil, CGSizeMake(1668, 2420));
  MVCheck(@"frame: an iPad's side button is on its top edge", tablet.keys[0].edge == MVEdgeTop && near(tablet.radius, 30), nil);
  MVFrameSpec android = MVFrameSpecOf(@"sdk_gphone64_arm64", @"android", @"nonsense", CGSizeMake(1080, 2400));
  MVCheck(@"frame: an unknown Android has its own frame, and a bad colour is ignored", android.cutout == MVCutoutHole && android.color != 0, nil);
}

static void checkLayout(void) {
  CGSize tall = CGSizeMake(402, 874);
  MVFrameSpec spec = MVFrameSpecOf(@"iPhone 17 Pro", @"ios", nil, CGSizeMake(1206, 2622));
  MVFrameLayout upright = MVLayOutFrame(spec, tall);
  MVCheck(@"frame: the screen sits in the middle of its body", near(upright.screen.origin.x, (upright.body.width - tall.width) / 2) && near(upright.screen.origin.y, (upright.body.height - tall.height) / 2), nil);
  MVCheck(@"frame: at one point a point it scales by one", near(upright.unit, 1), nil);
  MVCheck(@"frame: the body's corners wrap the screen's", upright.outer > upright.radius, nil);
  MVFrameLayout doubled = MVLayOutFrame(spec, CGSizeMake(804, 1748));
  MVCheck(@"frame: it scales with its picture", near(doubled.body.width, upright.body.width * 2), nil);
  CGRect up = MVFrameKeyRect(upright, spec.keys[1]), side = MVFrameKeyRect(upright, spec.keys[3]);
  MVCheck(@"frame: keys stand proud of the body, left and right", up.origin.x < 0 && CGRectGetMaxX(side) > upright.body.width, nil);
  MVFrameLayout turned = MVLayOutFrame(spec, CGSizeMake(874, 402));
  CGRect key = MVFrameKeyRect(turned, spec.keys[1]);
  MVCheck(@"frame: turned, a key stays on the body's edge", key.size.width > key.size.height && CGRectGetMaxY(key) > turned.body.height, NSStringFromRect(key));
  CGRect island = MVCutoutRect(spec, tall);
  MVCheck(@"frame: the island as a simulator's own picture has it", near(island.size.width, 126) && near(island.size.height, 37) && near(CGRectGetMidX(island), 201), nil);
  // laid out again at each step of a resize: its keys are moved, not made again, and another body brings its own
  MVFrameView *body = [MVFrameView new];
  body.showsFrame = YES;
  body.spec = spec;
  [body layOutScreen:tall in:NSMakeRect(0, 0, 460, 940)];
  NSArray<NSView *> *keys = [body.subviews copy];
  NSRect was = keys.firstObject.frame;
  [body layOutScreen:CGSizeMake(201, 437) in:NSMakeRect(0, 0, 230, 470)];
  MVCheck(@"frame: a resize moves the body's keys where they were made", keys.count == (NSUInteger)spec.keyCount && [body.subviews isEqual:keys] && near(NSHeight(keys.firstObject.frame) * 2, NSHeight(was)), [NSString stringWithFormat:@"%@ to %@", NSStringFromRect(was), NSStringFromRect(keys.firstObject.frame)]);
  body.spec = MVFrameSpecOf(@"iPhone SE (3rd generation)", @"ios", nil, CGSizeMake(750, 1334));
  [body layOutScreen:CGSizeMake(375, 667) in:NSMakeRect(0, 0, 440, 820)];
  MVCheck(@"frame: another body brings its own keys, a Home button with them", body.subviews.count == (NSUInteger)body.spec.keyCount + 1 && ![body.subviews containsObject:keys.firstObject], nil);
}

static void checkZoom(void) {
  MVCheck(@"zoom: fit takes the tighter side", near(MVFitScale(CGSizeMake(100, 200), CGSizeMake(400, 100)), 0.5), nil);
  double in = MVZoomStep(1, YES), out = MVZoomStep(in, NO);
  MVCheck(@"zoom: a step up and down comes back", in > 1 && near(out, 1), nil);
  MVCheck(@"zoom: a step from anywhere lands on a round step", near(MVZoomStep(1.01, YES), in), nil);
}

static void checkControls(void) {
  NSMutableArray *names = [NSMutableArray array];
  NSArray *listed = @[@"home", @"lock", @"volumeUp", @"volumeDown"];
  for (NSMenuItem *item in MVControlMenu(@"Device", listed).itemArray) [names addObject:item.representedObject];
  MVCheck(@"menu: a kind's own controls, by their names", [names isEqual:listed], names.description);
  NSUInteger shortcuts = 0;
  NSMutableSet *seen = [NSMutableSet set];
  NSArray *android = @[@"back", @"home", @"appSwitch", @"lock", @"volumeUp", @"volumeDown", @"quickSettings", @"notifications", @"rotateLeft", @"rotateRight"];
  NSMutableArray *menus = [NSMutableArray arrayWithArray:@[MVControlMenu(@"File", nil), MVControlMenu(@"Edit", nil), MVControlMenu(@"View", nil), MVControlMenu(@"Device", android)]];
  for (NSMenu *menu in menus) {
    for (NSMenuItem *item in menu.itemArray) {
      if (!item.keyEquivalent.length) continue;
      shortcuts++;
      [seen addObject:[NSString stringWithFormat:@"%@ %lu", item.keyEquivalent, (unsigned long)item.keyEquivalentModifierMask]];
    }
  }
  MVCheck(@"menu: no two controls share a shortcut", seen.count == shortcuts, nil);
  MVCheck(@"menu: every control has its symbol", MVControlImage(@"home") && MVControlImage(@"rotateLeft") && MVControlImage(@"controlCenter"), nil);
}

static void checkLive(void) {
  MVCheck(@"hud: a low rate with every frame on time is no fault", MVFramesState(@{@"fps": @20,
                                                                                   @"framesDrawn": @20,
                                                                                   @"jankyFrames": @0}) == MVLiveGood,
          nil);
  MVCheck(@"hud: a rate is judged by what came late", MVFramesState(@{@"framesDrawn": @20,
                                                                      @"jankyFrames": @4}) == MVLiveWarning &&
                                                          MVFramesState(@{@"framesDrawn": @12,
                                                                          @"jankyFrames": @10}) == MVLiveCritical,
          nil);
  MVCheck(@"hud: with no count of late frames there is no verdict", MVFramesState(@{@"fps": @12}) == MVLiveNeutral, nil);
  MVCheck(@"hud: one frozen frame is poor", MVStateOf(@"frozenFrames", 1) == MVLiveCritical && MVStateOf(@"frozenFrames", 0) == MVLiveGood, nil);
  MVCheck(@"hud: memory has no threshold to be judged by", MVStateOf(@"memoryMb", 4000) == MVLiveNeutral, nil);
  MVHud *hud = [[MVHud alloc] initWithFrame:NSMakeRect(0, 0, 180, 600)];
  [hud show:@{@"sample": @{@"at": @1, @"fps": @0, @"absent": @{@"cpuPercent": @"cannot measure CPU"}},
              @"noise": @[@"mirrored"]}];
  MVCheck(@"hud: a device that counted no frames shows a still screen, no fault", [[hud shownFor:@"fps"] isEqual:@"Still"], [hud shownFor:@"fps"]);
  [hud setPictureRate:0];
  [hud show:@{@"sample": @{@"at": @2}}];
  MVCheck(@"hud: a still picture is still, and no fault", [[hud shownFor:@"fps"] isEqual:@"Still"], [hud shownFor:@"fps"]);
  [hud setPictureRate:58];
  [hud show:@{@"sample": @{@"at": @3}}];
  MVCheck(@"hud: with no count from the device, the picture's own rate", [[hud shownFor:@"fps"] isEqual:@"58 fps"], [hud shownFor:@"fps"]);
  [hud show:@{@"sample": @{@"at": @4, @"fps": @30}}];
  MVCheck(@"hud: a device's own count comes first", [[hud shownFor:@"fps"] isEqual:@"30 fps"], [hud shownFor:@"fps"]);
  [hud show:@{@"sample": @{@"at": @4, @"fps": @20, @"absent": @{@"fps": @"the display, not the app"}}}];
  MVCheck(@"hud: what a source says of a reading stands beside it", [[hud whyFor:@"fps"] isEqual:@"the display, not the app"], [hud whyFor:@"fps"]);
  [hud show:@{@"sample": @{@"at": @5, @"absent": @{@"cpuPercent": @"cannot measure CPU"}}}];
  MVCheck(@"hud: a measure a device cannot give is a dash, never 0", [[hud shownFor:@"cpuPercent"] isEqual:@"\u2013"], [hud shownFor:@"cpuPercent"]);
}

/// The HUD shown stood at a dash on every card, with nothing to say it waited, until its first readings came.
static void checkHudWaits(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 400, 600) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  MVHud *hud = [[MVHud alloc] initWithFrame:NSMakeRect(0, 0, MVHudWidth, 600)];
  hud.hidden = YES;
  [window.contentView addSubview:hud];
  hud.hidden = NO;
  MVWaitView *waits = [hud valueForKey:@"_waits"];
  NSProgressIndicator *spinner = waits.indicator;
  MVCheck(@"hud: shown, it says it waits for its first readings over its cards, beside a spinner", !waits.hiddenOrHasHiddenAncestor && [waits.words isEqual:MVWord(@"Waiting for the first readings…")] && spinner.style == NSProgressIndicatorStyleSpinning && !spinner.hidden && waits.ticking && [[hud shownFor:@"fps"] isEqual:@"\u2013"], waits.words);
  waits.since = [NSDate dateWithTimeIntervalSinceNow:-12];
  MVCheck(@"hud: past 3 s it says how long it has waited, and has no Stop, as hiding it is what stops it", [waits.elapsed isEqual:MVFormat(@"%@ s", @[@"12"])] && !waits.stop, waits.elapsed);
  [hud show:@{@"sample": @{@"at": @1, @"fps": @30}}];
  MVCheck(@"hud: its first reading takes the wait away, and its clock", waits.hiddenOrHasHiddenAncestor && !waits.ticking && [[hud shownFor:@"fps"] isEqual:@"30 fps"], [hud shownFor:@"fps"]);
  hud.hidden = YES;
  hud.hidden = NO;
  MVCheck(@"hud: put away and shown again, it waits again from then", !waits.hiddenOrHasHiddenAncestor && !waits.elapsed.length && waits.ticking, waits.elapsed);
  [hud removeFromSuperview];
}

static void checkMeasures(void) {
  MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 600) target:NSNull.null];
  MVCheck(@"performance: a measure's control is the table's", MVFindControl(pane, @"measureLaunch") != nil && MVFindControl(pane, @"dashboard") != nil, nil);
  [pane show:@{@"sample": @{@"at": @1, @"memoryMb": @123, @"cpuPercent": @9.25, @"absent": @{@"fps": @"cannot count frames here"}}}];
  MVCheck(@"performance: readings stand as the cards say them", [[pane shownFor:@"memoryMb"] isEqual:@"123 MB"] && [[pane shownFor:@"cpuPercent"] isEqual:@"9.2 %"], [pane shownFor:@"cpuPercent"]);
  MVCheck(@"performance: a reading a device cannot give is a dash", [[pane shownFor:@"fps"] isEqual:@"\u2013"], [pane shownFor:@"fps"]);
  [pane showMeasuring:@"round 1 of 3"];
  MVCheck(@"performance: no second measure over the first", !MVFindControl(pane, @"measureScroll").enabled, nil);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms",
                       @"detail": @"dev.app"}];
  MVCheck(@"performance: a measure's result stands, and the next can start", [pane.lastResult containsString:@"412 ms"] && MVFindControl(pane, @"measureScroll").enabled, pane.lastResult);
  [pane showMeasured:@{@"ok": @YES,
                       @"flagged": @YES,
                       @"title": @"Scroll",
                       @"value": @"72% jank",
                       @"detail": @"3 rounds"}];
  MVCheck(@"performance: that a measure ran is no verdict, and what its tool found is marked", pane.lastMarked, nil);
  MVCheck(@"performance: a second result reaches the list, not only its rows", ((NSTableView *)((MVList *)[pane valueForKey:@"_results"]).documentView).numberOfRows == 2, nil);
  NSTextField *app = [pane valueForKey:@"_app"];
  [pane showHistory:@{@"results": @[],
                      @"app": @"Fixture"}];
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms",
                       @"detail": @"median of 5"}];
  MVCheck(@"performance: the pane names the app in front, which a measure restarts", [app.stringValue containsString:@"Fixture"] && pane.lastResult.length, app.stringValue);
  [pane showHistory:@{@"results": @[]}];
  MVCheck(@"performance: with no app of a person's in front it asks for one, and what was measured of another goes", [app.stringValue hasPrefix:@"Open an app"] && !pane.lastResult.length, app.stringValue);
  NSArray *before = @[@{@"title": @"Cold launch", @"value": @"400 ms"}];
  [pane showMeasured:@{@"ok": @YES,
                       @"flagged": @YES,
                       @"kept": @NO,
                       @"title": @"Scroll",
                       @"value": @"too few frames",
                       @"detail": @"1 of 3 rounds"}];
  [pane showHistory:@{@"results": before}];
  MVCheck(@"performance: a result the Mac kept no number of stays over what it kept before", [pane.lastResult containsString:@"too few frames"], pane.lastResult);
  [pane showMeasured:@{@"ok": @YES,
                       @"kept": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms"}];
  [pane showHistory:@{@"results": @[@{@"title": @"Cold launch", @"value": @"412 ms"}, before[0]]}];
  MVCheck(@"performance: one it kept is shown once, as the Mac keeps it", ((NSTableView *)((MVList *)[pane valueForKey:@"_results"]).documentView).numberOfRows == 3, nil);
  NSTextField *hint = [pane valueForKey:@"_hint"];
  [pane showMeasured:@{@"title": @"No measure", @"detail": @"relaunched with the frame probe", @"hint": @"open the screen to measure again"}];
  MVCheck(@"performance: a refusal says under the measures what to do next", !hint.hidden && [hint.stringValue isEqual:@"Open the screen to measure again"], hint.stringValue);
  [pane showMeasuring:@"round 1 of 3"];
  MVCheck(@"performance: and stops saying it once the next measure starts", hint.hidden, nil);
}

/// In a window that has been drawn, as a view with no window has no layer to give an animation to.
static NSView *resultsCardOf(MVPerfPane *pane, NSWindow **holder) {
  *holder = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 700) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  [(*holder).contentView addSubview:pane];
  [*holder display];
  return [pane valueForKey:@"_resultsCard"];
}

static MVPerfPane *newPane(void) {
  return [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 600) target:NSNull.null];
}

static void checkFirstResult(void) {
  NSWindow *holder;
  MVPerfPane *pane = newPane();
  NSView *card = resultsCardOf(pane, &holder);
  [pane showHistory:@{@"results": @[@{@"title": @"Cold launch", @"value": @"400 ms"}]}];
  [holder display];
  MVCheck(@"performance: a window opening on old results shows them, and nothing comes in", card.layer && !card.hidden && ![card.layer animationForKey:@"fade"], nil);
  pane = newPane();
  card = resultsCardOf(pane, &holder);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms",
                       @"detail": @"dev.app"}];
  MVCheck(@"performance: the first result just measured comes in", [card.layer animationForKey:@"fade"] != nil, nil);
}

/// e16: a measure that restarted the app six times, and then the pane said nothing had moved for 282 s.
static void checkHeldSentence(void) {
  MVPerfPane *pane = newPane();
  NSTextField *sentence = [pane valueForKey:@"_sentence"];
  [pane show:@{@"sample": @{@"at": @1, @"fps": @0}}];
  [pane setValue:@(MVNowMs() - 282000) forKey:@"_heldSince"];
  [pane showMeasuring:@"launch 1 of 5"];
  [pane show:@{@"sample": @{@"at": @2, @"fps": @2}}];
  MVCheck(@"performance: while a measure runs the pane holds its sentence, and no figure of before stands as now", [sentence.stringValue isEqual:@"Readings wait while a measure runs"] && [[pane shownFor:@"fps"] isEqual:@"\u2013"], sentence.stringValue);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms"}];
  [pane show:@{@"sample": @{@"at": @3, @"fps": @0}}];
  MVCheck(@"performance: after it, how long nothing has moved is counted from then", [sentence.stringValue isEqual:@"Nothing moving"], sentence.stringValue);
}

/// e06 and w24: the capsule said 1 fps and the pane 3, the one the picture's rate and the other the app's.
static void checkRates(void) {
  MVPerfPane *pane = newPane();
  NSTextField *title = [[[pane valueForKey:@"_trends"] firstObject] valueForKey:@"title"];
  [pane show:@{@"sample": @{@"at": @1, @"fps": @33}}];
  MVCheck(@"performance: a rate the device counts is the app's, and says so", [title.stringValue isEqual:@"App frame rate"], title.stringValue);
  [pane setPictureRate:29];
  [pane show:@{@"sample": @{@"at": @2}}];
  MVCheck(@"performance: one it does not is the picture's, as the capsule's is", [title.stringValue isEqual:@"Picture frame rate"] && [[pane shownFor:@"fps"] isEqual:@"29 fps"], title.stringValue);
}

/// w30, e16 and w29: a sheet's raw system names, a card with room under one row, and an Inspector that said to choose a
/// device standing in a window of its own.
static void checkSheetAndCard(void) {
  NSString *system = MVSystemName(@{@"id": @"system-images;android-36;google_apis_playstore;arm64-v8a", @"name": @"API 36, google apis playstore"});
  MVCheck(@"new device: an Android system says its version, its API and what it comes with", [system isEqual:@"Android 16 (API 36), Google Play"], system);
  MVCheck(@"new device: an iOS runtime keeps its name", [MVSystemName(@{@"id": @"com.apple.CoreSimulator.SimRuntime.iOS-27-2", @"name": @"iOS 27.2"}) isEqual:@"iOS 27.2"], nil);
  NSWindow *holder;
  MVPerfPane *pane = newPane();
  NSView *card = resultsCardOf(pane, &holder);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms"}];
  [holder layoutIfNeeded];
  MVCheck(@"performance: a card of one result is as tall as its row", card.frame.size.height < 80, [NSString stringWithFormat:@"%.0f", card.frame.size.height]);
  MVInspectorSlot *slot = [MVInspectorSlot new];
  [slot sayEmpty:@"Its numbers are in its own window."];
  MVCheck(@"inspector: it says where a device's numbers are", [[[slot valueForKey:@"_empty"] stringValue] isEqual:@"Its numbers are in its own window."], nil);
}

/// w27 and w28: two devices in the hub's room, its bar on the second and its sidebar on the first, neither picture named,
/// and a touch that failed on one said nowhere.
static void checkRoomPair(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[@{@"id": @"a", @"serial": @"a", @"kind": @"emulator", @"state": @"running", @"name": @"First"},
                            @{@"id": @"b", @"serial": @"b", @"kind": @"simulator", @"state": @"running", @"name": @"Second"}]}];
  MVWindow *one = [[MVWindow alloc] initInRoom:hub.room], *two = [[MVWindow alloc] initInRoom:hub.room];
  one.behind = two.behind = YES;
  // as the parent attaches a pair: each side said in its look
  [one configure:@{@"title": @"First",
                   @"stage": @"a",
                   @"look": @{@"pair": @"left"}}];
  [two configure:@{@"title": @"Second",
                   @"stage": @"b",
                   @"look": @{@"pair": @"right"}}];
  MVList *list = [hub valueForKey:@"_list"];
  MVCheck(@"room pair: the sidebar chooses the device whose bar is up", [list.selected.key isEqual:@"b"], list.selected.key);
  [one setPair:@{@"both": @YES,
                 @"with": @"Second"}];
  [two setPair:@{@"both": @YES,
                 @"with": @"First",
                 @"failing": @"No Add here"}];
  NSTextField *first = [one valueForKey:@"_sideName"], *second = [two valueForKey:@"_sideName"];
  MVCheck(@"room pair: each picture says whose it is and where a touch goes", !first.hidden && [first.stringValue isEqual:@"First · To both"], first.stringValue);
  MVCheck(@"room pair: a touch that failed on one says why under it, in its colour, though the bar is the other's", !second.hidden && [second.stringValue isEqual:@"Second · No Add here"] && ![second.textColor isEqual:first.textColor], second.stringValue);
  // a failure is no recording: its symbol, and the ring around its device, are its own
  [one setRecording:YES];
  CAShapeLayer *recording = [[one valueForKey:@"_frame"] valueForKey:@"_ring"], *failed = [[two valueForKey:@"_frame"] valueForKey:@"_ring"];
  MVCheck(@"room pair: a failure's symbol and ring are not a recording's", two.line.tone == MVToneFailed && ![MVToneSymbol(MVToneFailed) isEqual:MVToneSymbol(one.line.tone)] && !CGColorEqualToColor(recording.strokeColor, failed.strokeColor), [NSString stringWithFormat:@"%@ | %@", recording.strokeColor, failed.strokeColor]);
  [one setRecording:NO];
  [one leave];
  [two showSide];
  MVCheck(@"room pair: a device alone says nothing of a side", second.hidden, nil);
}

static void checkPair(void) {
  MVStatusLine *line = [MVStatusLine new];
  line.name = @"Phone";
  line.state = @"Live";
  MVCheck(@"pair: a window alone says nothing of one", ![line.stringValue containsString:@"To both"], line.stringValue);
  line.both = YES;
  line.pairing = @"To both";
  MVCheck(@"pair: a window says where a touch goes", [line.stringValue containsString:@"To both"], line.stringValue);
  line.failing = @"No Add here";
  MVCheck(@"pair: what failed stands in its place", [line.stringValue containsString:@"No Add here"] && ![line.stringValue containsString:@"To both"], line.stringValue);
  line.failing = nil;
  MVCheck(@"pair: a touch that lands clears it", [line.stringValue containsString:@"To both"], line.stringValue);
  MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 600) target:NSNull.null];
  MVCheck(@"pair: a journey is measured from the pane the others are", MVFindControl(pane, @"journey") != nil, nil);
  NSRect room = NSMakeRect(0, 0, 1512, 900);
  NSPoint left = MVBesideOrigin(room, NSMakeSize(640, 800), YES), right = MVBesideOrigin(room, NSMakeSize(700, 600), NO);
  MVCheck(@"pair: two windows stand either side of the middle", left.x + 640 < 756 && right.x > 756, nil);
  MVCheck(@"pair: their tops are level", left.y + 800 == right.y + 600, nil);
  MVCheck(@"pair: a wide window stays on the screen", MVBesideOrigin(room, NSMakeSize(900, 600), YES).x == 0, nil);
  NSPoint first = MVRowOrigin(room, NSMakeSize(360, 780), 1, 4), last = MVRowOrigin(room, NSMakeSize(360, 780), 4, 4);
  MVCheck(@"side by side: four windows stand in a row, the first at the left and the last at the right, their tops level", first.x < 378 && last.x >= 1134 && last.x + 360 <= 1512 && first.y == last.y, nil);
  MVCheck(@"side by side: a window wider than its place stays on the screen", MVRowOrigin(room, NSMakeSize(900, 600), 4, 4).x + 900 <= 1512, nil);
}

/// A window that keeps what its controls ask for, and does none of it.
@interface MVAskedWindow : MVWindow
@property(nonatomic) NSMutableArray<NSString *> *asked;
@end

@implementation MVAskedWindow
- (void)perform:(NSString *)name {
  [self.asked addObject:name ?: @"nothing"];
}
@end

/// A click by the window's own events on each button of its bar, on each kind of device: not one is a call to what it does.
static void checkClicks(void) {
  NSArray *kinds = @[@[@"home", @"lock", @"volumeUp"], @[@"back", @"home", @"appSwitch", @"lock"], @[@"crown", @"crownUp", @"crownDown"]];
  for (NSArray<NSString *> *controls in kinds) {
    MVAskedWindow *window = [MVAskedWindow new];
    window.asked = [NSMutableArray array];
    window.behind = YES;
    [window configure:@{@"title": @"clicks",
                        @"look": @{@"controls": controls}}];
    // room for the whole toolbar, which folds into its own menu where it has none
    [window.nsWindow setContentSize:NSMakeSize(1000, 700)];
    [window.nsWindow displayIfNeeded];
    NSMutableArray<NSString *> *names = [NSMutableArray arrayWithArray:@[@"screenshot", @"record", @"recordFlow", @"hud"]];
    for (NSString *name in @[@"back", @"home", @"appSwitch", @"lock", @"crown", @"crownUp", @"crownDown"])
      if ([controls containsObject:name]) [names addObject:name];
    [names addObject:@"inspector"];
    for (NSString *name in names) {
      [window pokeClick:name];
      for (NSEvent *e; (e = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:[NSDate dateWithTimeIntervalSinceNow:0.05] inMode:NSDefaultRunLoopMode dequeue:YES]);) [NSApp sendEvent:e];
    }
    MVCheck(@"clicks: every button of a bar does what its name says", [window.asked isEqual:names], [window.asked componentsJoinedByString:@" "]);
  }
}

/// Every key of a menu and those under it, by what it is pressed with: each is one item's alone.
static void addKeys(NSMenu *menu, NSMutableArray<NSString *> *keys) {
  for (NSMenuItem *item in menu.itemArray) {
    if (item.keyEquivalent.length) [keys addObject:[NSString stringWithFormat:@"%lu+%@", (unsigned long)item.keyEquivalentModifierMask, item.keyEquivalent.lowercaseString]];
    if (item.submenu) addKeys(item.submenu, keys);
  }
}

/// The hub's menu bar, as a Mac app's: a device's items go to the device chosen, and without one say why they wait.
static void checkMenuBar(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSMenu *bar = MVHubMenu(hub);
  NSArray *titles = [[bar.itemArray valueForKey:@"title"] subarrayWithRange:NSMakeRange(1, bar.numberOfItems - 1)];
  NSArray *named = @[MVWord(@"File"), MVWord(@"Edit"), MVWord(@"View"), MVWord(@"Device"), MVWord(@"Window"), MVWord(@"Help")];
  MVCheck(@"menu bar: File, Edit, View, Device, Window and Help, after the app's own", [titles isEqual:named], [titles componentsJoinedByString:@"|"]);
  NSMenu *device = [bar itemWithTitle:MVWord(@"Device")].submenu;
  [hub menuNeedsUpdate:device];
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  addKeys(bar, keys);
  MVCheck(@"menu bar: each key is one item's alone", keys.count > 20 && [NSSet setWithArray:keys].count == keys.count, [keys componentsJoinedByString:@" "]);
  NSMenuItem *shot = [device itemAtIndex:[device indexOfItemWithRepresentedObject:@"screenshot"]];
  NSMenuItem *shake = [device itemWithTitle:MVWord(@"Shake")];
  MVCheck(@"menu bar: a device's item waits for one, and says why", ![hub validateMenuItem:shot] && [shot.toolTip isEqual:MVWord(@"Choose a running device first.")] && !shake.action && shake.toolTip.length, shot.toolTip);
  NSMenuItem *power = [device itemAtIndex:0];
  MVCheck(@"menu bar: and so does Start", ![hub validateMenuItem:power] && power.toolTip.length, power.toolTip);
  NSMenu *file = [bar itemWithTitle:MVWord(@"File")].submenu;
  BOOL answers = YES;
  for (NSMenuItem *item in file.itemArray)
    if (item.action && item.action != @selector(control:) && item.action != @selector(performClose:)) answers = answers && [hub respondsToSelector:item.action];
  MVCheck(@"menu bar: what File makes and opens, the hub does", answers && [file itemWithTitle:MVWord(@"New Simulator…")].keyEquivalent.length, nil);
  [hub show:@{@"devices": @[@{@"id": @"u", @"serial": @"u", @"kind": @"simulator", @"state": @"running", @"name": @"U"}]}];
  MVAskedWindow *window = [[MVAskedWindow alloc] initInRoom:hub.room];
  window.asked = [NSMutableArray array];
  window.behind = YES;
  [window configure:@{@"title": @"menu bar",
                      @"look": @{@"controls": @[@"home", @"rotateLeft"]}}];
  [window useToolbar];
  [hub menuNeedsUpdate:device];
  NSMenuItem *turn = [device itemAtIndex:[device indexOfItemWithRepresentedObject:@"rotateLeft"]];
  [hub control:turn];
  MVCheck(@"menu bar: with a device chosen, its items go to it, and Start says Shut Down", [hub validateMenuItem:turn] && [window.asked isEqual:@[@"rotateLeft"]] && [hub validateMenuItem:[device itemAtIndex:0]] && [[device itemAtIndex:0].title isEqual:MVWord(@"Shut Down")], [window.asked componentsJoinedByString:@" "]);
}

/// More's items, fired by the menu itself, on a window of its own and on one in a room: no menu opens here, as one would on
/// a person's screen. What the room's window answers to is the hub, and no item may rest on that.
static void checkMenus(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSArray *controls = @[@"back", @"home", @"appSwitch", @"lock", @"rotateLeft", @"rotateRight", @"copy"];
  NSArray *names = @[@"rotateLeft", @"rotateRight", @"copy", @"zoomIn"];
  for (MVAskedWindow *window in @[[MVAskedWindow new], [[MVAskedWindow alloc] initInRoom:hub.room]]) {
    window.asked = [NSMutableArray array];
    window.behind = YES;
    [window configure:@{@"title": @"menus",
                        @"look": @{@"controls": controls}}];
    for (NSString *name in names) [window pokeMenu:name];
    MVCheck(@"menus: an item of More reaches its window, alone and in a room", [window.asked isEqual:names], [window.asked componentsJoinedByString:@" "]);
    [window.asked removeAllObjects];
    NSMenu *frame = [(MVView *)window.screenView deviceMenu];
    [frame performActionForItemAtIndex:[frame indexOfItemWithRepresentedObject:@"rotateLeft"]];
    MVCheck(@"menus: and so does an item of the frame's own menu", [window.asked isEqual:@[@"rotateLeft"]], [window.asked componentsJoinedByString:@" "]);
  }
}

static void checkHubChoice(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSDictionary *phone = @{@"id": @"p", @"serial": @"p", @"kind": @"phone", @"state": @"running", @"name": @"A phone"};
  NSDictionary *simulator = @{@"id": @"s", @"serial": @"s", @"kind": @"simulator", @"state": @"running", @"name": @"A simulator"};
  [hub show:@{@"devices": @[phone]}];
  MVCheck(@"hub: a phone streams only when a person chooses it", hub.chosen == nil, hub.chosen);
  [hub show:@{@"devices": @[phone, simulator]}];
  MVCheck(@"hub: a simulator already running may show at once", [hub.chosen isEqual:@"s"], hub.chosen);
}

static void checkGlass(void) {
  NSView *content = [NSView new];
  NSView *pane = MVGlass(content, 20, NO);
  BOOL system = NSClassFromString(@"NSGlassEffectView") != nil;
  // the glass or its stand-in, and what it holds is in it either way
  MVCheck(@"glass: a pane holds its content", system ? [pane valueForKey:@"contentView"] == content : content.superview == pane, nil);
}

static void checkGestures(void) {
  MVCheck(@"pinch: fingers spread with the magnification", near(MVPinchGap(100, 0.5, 400), 150), nil);
  MVCheck(@"pinch: never onto each other, nor off the screen", near(MVPinchGap(10, -0.9, 400), 8) && near(MVPinchGap(390, 0.5, 400), 400), nil);
  MVView *view = [MVView new];
  [view setMarkedText:@"´" selectedRange:NSMakeRange(1, 0) replacementRange:NSMakeRange(NSNotFound, 0)];
  MVCheck(@"text: a dead key waits to be composed", view.hasMarkedText, nil);
  [view insertText:@"é" replacementRange:NSMakeRange(NSNotFound, 0)];
  MVCheck(@"text: a composed character clears what was waiting", !view.hasMarkedText, nil);
}

void MVCheckFrame(void) {
  checkTable();
  checkLayout();
  checkZoom();
  checkControls();
  checkGlass();
  checkLive();
  checkHudWaits();
  checkMeasures();
  checkFirstResult();
  checkHeldSentence();
  checkRates();
  checkSheetAndCard();
  checkRoomPair();
  checkPair();
  checkClicks();
  MVCheckClickAnswer();
  checkMenus();
  checkMenuBar();
  checkHubChoice();
  MVCheckMood();
  checkGestures();
}
