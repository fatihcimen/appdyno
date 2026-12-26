// Link and Push, in a panel of their own beside a device.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// Whether a pane, by the index `showPane:` takes, stands in the Send panel and not in the Inspector.
BOOL MVSendsFrom(NSInteger pane);

/// One to a device's Inspector, which holds its panes: it floats over the app's windows while the app is in front, names
/// its device in its title, and takes the keyboard only for a field a person clicks or asks for. Its window is made as
/// it is first shown.
@interface MVSendPanel : NSObject
- (instancetype)initWithInspector:(MVInspector *)inspector;
/// The pane it shows, Links or Push, by the index `showPane:` takes.
@property(nonatomic, readonly) NSInteger chosen;
/// It stands, in sight or behind for a test.
@property(nonatomic, readonly) BOOL shown;
/// Its window, where it was made.
@property(nonatomic, readonly, nullable) NSPanel *panel;
/// A pane shown in it, which asks the parent what it lists; `focus`: the panel takes the keyboard and its first field
/// types, as a person asked for the pane by its command. Nothing else takes the keyboard from the device's window.
- (void)show:(NSInteger)pane focus:(BOOL)focus;
/// Its title follows its device's name.
- (void)retitle;
- (void)close;
@end

NS_ASSUME_NONNULL_END
