// A window's parts, for the files it is split across.
#import "Viewer.h"
#import "Window.h"
#import <stdatomic.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVWindow () {
  MVOffscreenWindow *_window;
  BOOL _hosted;
  NSView *_stage;
  MVFrameView *_frame;
  MVView *_view;
  MVInspector *_inspector;
  MVInspectorSlot *_slot;
  MVToolbar *_bar;
  NSToolbar *_toolbar;
  MVHud *_hud;
  NSTextField *_sideName;
  BOOL _hudding, _reading, _recording, _waitingForPerson;
  __weak MVRoomView *_room;
  MVRootView *_root;
  MVBackdrop *_backdrop;
  NSInteger _side;
  MVStatusLine *_line;
  MVPictureLayers *_layers;
  CGSize _picture;
  double _zoom;
  int _turns;
  /// Stats seconds running in which the picture moved.
  int _moving;
  NSString *_name, *_kind;
  NSDictionary *_look;
  NSPopover *_numbers;
  /// Its picture is one from before it was kept, until the next is taken, on any thread: it stands dimmed until then.
  atomic_bool _stale;
  dispatch_block_t _onPicture;
  /// The Inspector a person left for this device was put back, as the window first held it.
  BOOL _keptBack;
  /// A person's zoom, or one kept from before: the window may be as narrow as its least, where it opens no narrower than
  /// a toolbar's controls need.
  BOOL _zoomChosen;
}
- (double)fitZoom;
- (void)setZoom:(double)zoom;
- (void)setFrameShown:(BOOL)shown;
- (void)toggleInspector;
- (void)layoutPicture;
- (void)watchReadings;
- (void)toggleHud;
@end

/// A device's bar, kept by the room it leaves for the next device with the same controls.
@interface MVToolbar ()
@property(nonatomic, readonly) NSArray<NSArray<NSString *> *> *groups;
/// Its clicks go to `target` now, and what was said or painted on it for the device before is as the bar was made.
- (void)serve:(id)target;
@end

@interface MVRootView ()
/// A package dropped on it, by its path: whether it is taken.
@property(nonatomic, copy, nullable) BOOL (^onDrop)(NSString *path);
@end

@interface MVWindow (Drop)
/// A package dropped on the device installs it, by the Apps pane, which opens.
- (void)takeDrops;
@end

/// A window of a device the hub keeps ready, out of its room.
@interface MVWindow (Kept)
/// It stands in no room now, though it has one: what the room holds, its bar and its Inspector, are another's.
@property(nonatomic, readonly) BOOL outOfRoom;
- (void)comeBack;
/// Dimmed until its next picture, which `then` hears of, on the main thread.
- (void)dimUntilPicture:(dispatch_block_t)then;
- (void)pictureCame;
@end

@interface MVWindow (Inspector)
- (void)splitAround:(NSView *)root;
- (void)holdInspector;
- (void)letGoOfInspector;
- (void)openInspector:(BOOL)open;
- (void)keepInspector;
/// Where the device stands and where the Inspector does, in the window: nothing may stand over a device.
@property(nonatomic, readonly) NSRect deviceInWindow, inspectorInWindow;
@end

NS_ASSUME_NONNULL_END
