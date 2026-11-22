// A device chosen again in the hub: it stands at once as its stream last left it, and is taken for no live picture.
#import "HubParts.h"
#import "SelfTest.h"

static BOOL dimmed(MVWindow *window) {
  return ![[[window valueForKey:@"_layers"] valueForKey:@"_dim"] isHidden];
}

static NSView *rootOf(MVWindow *window) {
  return [window valueForKey:@"_root"];
}

void MVCheckStill(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[@{@"id": @"still-1", @"serial": @"still-1", @"name": @"Pixel 9", @"kind": @"emulator", @"state": @"running", @"platform": @"android"}],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  NSDictionary *attach = @{@"stage": @"still-1",
                           @"title": @"Pixel 9",
                           @"source": @{@"kind": @"pixels", @"file": @"/nonexistent"},
                           @"look": @{@"frame": @{@"platform": @"android"}, @"controls": @[@"back", @"home"]}};
  // a stream that showed one picture, then ended as another device was chosen
  MVStage *first = [[MVStage alloc] initNamed:@"still-1" room:hub.room windowless:NO];
  first.behind = YES;
  first.onGone = ^{
  };
  [first handle:@"attach" message:attach];
  MVPump(0.2);
  CVPixelBufferRef picture = NULL;
  CVPixelBufferCreate(NULL, 108, 240, kCVPixelFormatType_32BGRA, (__bridge CFDictionaryRef) @{(id)kCVPixelBufferIOSurfacePropertiesKey: @{}}, &picture);
  // the missing file's source has gone: one that never starts stands in its place, and its picture is the stage's
  MVSourcePixels *standing = [[MVSourcePixels alloc] initWithOptions:@{} sink:first];
  [first setValue:standing forKey:@"_source"];
  [first source:standing size:CGSizeMake(108, 240) codec:@"h264"];
  [first source:standing image:picture];
  CVBufferRelease(picture);
  MVPump(0.2);
  [first handle:@"quit" message:@{}];
  [said removeAllObjects];
  MVWindow *gone = [first valueForKey:@"_window"];
  MVCheck(@"chosen again: a stream that ended leaves its room and keeps its last picture", rootOf(gone).superview == nil && [MVStage hasStill:@"still-1"] && ![MVStage hasStill:@"still-2"], nil);

  // chosen again: in its room at once, before a pass of the main thread, dimmed under the words that it connects
  // another device's stream stands in the room, and has the bar, as it is chosen away from
  MVStage *other = [[MVStage alloc] initNamed:@"still-2" room:hub.room windowless:NO];
  other.behind = YES;
  other.onGone = ^{
  };
  NSMutableDictionary *otherAttach = [attach mutableCopy];
  otherAttach[@"stage"] = @"still-2";
  [other handle:@"attach" message:otherAttach];
  MVWindow *otherWindow = [other valueForKey:@"_window"];
  BOOL otherStood = rootOf(otherWindow).superview == hub.room;
  [hub choose:nil];
  [hub choose:@"still-1"];
  [said removeAllObjects];
  MVStage *again = [[MVStage alloc] initNamed:@"still-1" room:hub.room windowless:NO];
  again.behind = YES;
  [again showStill];
  MVWindow *window = [again valueForKey:@"_window"];
  id card = [[window valueForKey:@"_overlay"] valueForKey:@"_stateCard"];
  CGSize size = [[window valueForKey:@"_picture"] sizeValue];
  MVCheck(@"chosen again: it stands at once as it was last seen, dimmed, saying it connects", again.isStill && rootOf(window).superview == hub.room && CGSizeEqualToSize(size, CGSizeMake(108, 240)) && dimmed(window) && card != nil,
          [NSString stringWithFormat:@"in the room %d, picture %.0fx%.0f, dimmed %d, said %d", rootOf(window).superview == hub.room, size.width, size.height, dimmed(window), card != nil]);
  // what the device chosen away from says as it goes is its own
  NSArray<NSDictionary *> *ofIt = [said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"stage != %@", @"still-2"]];
  MVCheck(@"chosen again: the parent hears nothing of it", !ofIt.count, [[ofIt valueForKey:@"op"] componentsJoinedByString:@"|"]);
  MVCheck(@"chosen again: the device chosen away from leaves the room at once, and does not share it", otherStood && rootOf(otherWindow).superview == nil, [NSString stringWithFormat:@"stood %d, stands %d", otherStood, rootOf(otherWindow).superview != nil]);
  [other handle:@"quit" message:@{}];
  [said removeAllObjects];
  // a click on it, before its stream came, takes no bar away
  NSToolbar *bar = hub.room.window.toolbar;
  void (^touched)(void) = [[window valueForKey:@"_view"] valueForKey:@"onTouched"];
  if (touched) touched();
  MVCheck(@"chosen again: a click on it leaves the hub's bar standing", bar && hub.room.window.toolbar == bar, nil);

  // the parent's stream takes it up, and its word that the stream is live takes the dimming away
  [again handle:@"attach" message:attach];
  [again handle:@"status" message:@{@"state": @"live"}];
  MVCheck(@"chosen again: the parent's attach takes it up, and a live stream shows undimmed", !again.isStill && [again valueForKey:@"_window"] == window && !dimmed(window), nil);
  again.onGone = ^{
  };
  [again handle:@"quit" message:@{}];

  // chosen and left before its stream came: it goes, and nothing is said
  MVStage *left = [[MVStage alloc] initNamed:@"still-1" room:hub.room windowless:NO];
  left.behind = YES;
  [left showStill];
  MVWindow *leftWindow = [left valueForKey:@"_window"];
  [said removeAllObjects];
  [left putAway];
  MVCheck(@"chosen again: one left before its stream came goes, and nothing is said", rootOf(leftWindow).superview == nil && !said.count, [[said valueForKey:@"op"] componentsJoinedByString:@"|"]);

  // a device that stops keeps no picture: chosen again, it starts anew
  [MVStage keepStillsOf:@[@{@"id": @"still-1", @"state": @"running"}]];
  BOOL kept = [MVStage hasStill:@"still-1"];
  [MVStage keepStillsOf:@[@{@"id": @"still-1", @"state": @"stopped"}]];
  MVCheck(@"chosen again: a device that stops keeps no picture of before", kept && ![MVStage hasStill:@"still-1"], nil);
  MVTapEmits(nil);
  [hub.room.window orderOut:nil];
}
