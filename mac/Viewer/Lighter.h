// What a light simulator or emulator goes without, a feature at a time: checked, it is on. Behind Lighter in the sheet
// that makes a device, and in a sheet of its own for one that exists.
#import "Window.h"
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// A checkbox for each feature, with what does not work without it under its name. They scroll past a few.
@interface MVLighterList : NSView
/// `folded`: a chevron alone stands, until a person opens it.
- (instancetype)initFolded:(BOOL)folded;
/// The features as the parent tells them. One that comes with no state is a new device's: off, or as it was checked here.
- (void)show:(nullable NSArray *)features;
/// Those checked, by the ids the parent knows them by.
@property(nonatomic, readonly, copy) NSArray<NSString *> *kept;
@property(nonatomic) BOOL enabled;
/// A box was pressed, or the list opened or closed, which makes it taller or shorter.
@property(nonatomic, copy, nullable) void (^onChange)(void);
@end

/// The features of one device, as they stand on it, to be changed and saved.
NS_SWIFT_UI_ACTOR
@interface MVLighterSheet : NSObject
/// Of a device as the hub lists it; it reads until the parent has told how each stands.
- (instancetype)initWithDevice:(NSDictionary *)device NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;
- (void)standIn:(NSWindow *)window;
/// How each stands, or why that could not be read or changed; after Save it closes the sheet.
- (void)heard:(NSDictionary *)features;
/// Save was pressed: those a person turned on and those they turned off, by id, and no other.
@property(nonatomic, copy, nullable) void (^onSave)(NSArray<NSString *> *on, NSArray<NSString *> *off);
@property(nonatomic, readonly) BOOL standing;
@end

/// That sheet, from the row's menu in the sidebar and from the menu bar's Device menu.
@interface MVHub (Lighter)
/// Its item in a device's menu, dimmed for a phone.
- (NSMenuItem *)lighterItem:(SEL)action;
- (void)lighterClicked:(nullable id)sender;
- (void)lighterShown:(nullable id)sender;
/// What the parent said of a device's features.
- (void)heardFeatures:(NSDictionary *)features;
@end

NS_ASSUME_NONNULL_END
