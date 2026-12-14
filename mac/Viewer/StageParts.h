// A stage's parts, for the files it is split across.
#import "Motion.h"
#import "Viewer.h"
#import "Window.h"
#import <os/lock.h>
#import <stdatomic.h>

@interface MVStage () {
  MVStats *_stats;
  MVWindow *_window;
  id<MVSource> _source;
  NSString *_name;
  NSView *_room;
  BOOL _windowless;
  NSString *_lastSized, *_codec;
  CGSize _sourceSize;
  int _turns;
  MVWatch *_watch;
  /// Counts each attach and detach: an attach handed to a later pass is dropped where another came first.
  NSUInteger _attaching;
  /// A window made to say Connecting waits for the pass that orders it in.
  BOOL _raising;
  /// The newest tick that came while there was no source, for the one an attach makes; under the lock of `self`.
  NSDictionary *_earlyTick;
  /// What the parent attached with: with the latest picture, what a still is made of.
  NSDictionary *_attach;
  /// It stands as its device was last seen, and the parent has attached no stream yet.
  BOOL _still;
  /// The window is covered, as it last said: a source made since has yet to hear it.
  BOOL _hidden;
  /// Kept ready out of the room: its source is hidden, whatever its window says.
  BOOL _kept;
  /// New sizes and turns told, and laid out: a size is laid out on the main thread with the first picture of it, so the
  /// window shows the last picture of the shape before until then, and each picture between waits there too.
  _Atomic(uint64_t) _shapes, _laidOut;
  /// Of the sizes and turns told, those the main thread has heard.
  uint64_t _heard;
  /// The pictures handed over, counted, and the latest of them on its layer, which the lock keeps in step with the layer.
  _Atomic(uint64_t) _handed;
  uint64_t _taken;
  id _latest;
  os_unfair_lock _taking;
  /// The main thread follows the latest picture now and then (`follow`), and each one only while a watch reads them.
  _Atomic(bool) _following, _watching;
  /// The main thread's: the picture it followed last, and whether it looks again soon.
  id _followed;
  BOOL _looksAgain;
}
- (void)makeWindow;
/// To the parent, as this stage's.
- (void)say:(nonnull NSDictionary *)message;
/// Its window is covered, or seen again: a kept stage's picture stays hidden.
- (void)setHidden:(BOOL)hidden;
/// The picture on the layer now, from any thread.
- (nullable id)latest;
@end

/// A test's press of what a person presses, handed to the part of the window it is for.
@interface MVStage (Poke)
- (void)poke:(nonnull NSDictionary *)m;
@end
