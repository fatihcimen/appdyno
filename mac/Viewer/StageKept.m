// A device left in the hub's room, kept ready: its stream goes on out of sight, read and not drawn, and chosen again it
// stands at once, live, with nothing to open. The parent keeps as many as each kind's cost allows, and ends the rest.
#import "HubParts.h"
#import "StageParts.h"
#import "WindowParts.h"

@implementation MVWindow (Kept)

- (BOOL)outOfRoom {
  return _room && _root.superview != _room;
}

/// Back in its room as it left it, with its bar, its Inspector and the keyboard: the bar and the Inspector are the
/// room's, and went to the device that stood there meanwhile.
- (void)comeBack {
  if (!self.outOfRoom) return;
  _root.frame = _room.bounds;
  [_room addSubview:_root];
  if (_bar) [self useToolbar];
  else [self addControls];
  // a bar handed on from another device says nothing of this one's: what it records is said again
  if (_recording) [self setRecording:YES];
  if (self.inspector.flow.recording) [self paintFlow:YES];
  [_window makeFirstResponder:_view];
}

- (void)dimUntilPicture:(dispatch_block_t)then {
  _onPicture = then;
  atomic_store(&_stale, true);
  [_layers setDimmed:YES];
}

- (void)expectPicture {
  atomic_store(&_awaited, true);
  [self.overlay expectPicture];
}

- (void)pictureCame {
  [self.overlay pictureDrawn];
  if (_line.state) [_layers setDimmed:!_line.live];
  dispatch_block_t then = _onPicture;
  _onPicture = nil;
  if (then) then();
}

@end

@implementation MVStage (Kept)

/// Left for another device: off the room, its source hidden as a covered window's is, all it says to the parent going on.
- (void)keep {
  if (_kept || _still || !_window) return;
  MV_PROBE(MVProbeAction(@"keep", MVNowMs()));
  _kept = YES;
  [_window leave];
  [self setHidden:_hidden];
}

/// A device left while its stream opened comes kept: its window stands out of the room from the first.
- (void)keepFromStart {
  _kept = YES;
}

/// Chosen again: in the room in this pass, as it was. A simulator's surface and an emulator's file hold the screen as it
/// is now, and its picture is that at once. A phone's stream moves again from its next keyframe, which showing it asks
/// for: until that picture comes, the one it has is from before it was left, and stands dimmed, never as live.
- (void)stand {
  if (!_kept) return;
  MV_PROBE(MVProbeAction(@"stand", MVNowMs()));
  _kept = NO;
  [_window comeBack];
  __weak MVStage *weak = self;
  BOOL keyed = [(id)_source respondsToSelector:@selector(startRecording:)];
  if (keyed) [_window dimUntilPicture:^{
    [weak sayStood];
  }];
  [self setHidden:_hidden];
  if (!keyed) [self sayStood];
}

/// The parent hears a first picture of a live stream, as a stream that came would say it; one paused for a measure, or
/// waiting, says nothing it is not, and one left again meanwhile says nothing.
- (void)sayStood {
  if (!_kept && _window.line.live && _stats.size.width > 0 && _codec) [self say:@{@"op": @"first", @"w": @(_stats.size.width), @"h": @(_stats.size.height), @"codec": _codec}];
}

- (BOOL)isKept {
  return _kept;
}

/// It stands in the room with its stream: what a choice of another device keeps.
- (BOOL)stands {
  return !_kept && !_still && _window && !_window.outOfRoom;
}

@end
