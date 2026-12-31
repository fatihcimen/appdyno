// Settings' window from the inside: its panes, each in a file of its own, and the layout they share, as a Mac's own
// settings are laid out.
#import "Settings.h"

NS_ASSUME_NONNULL_BEGIN

/// Settings' panes by their identifiers, in the toolbar's order.
extern NSString *const MVSettingsGeneral, *const MVSettingsWindow, *const MVSettingsText, *const MVSettingsFigma, *const MVSettingsMac;

/// Each row's name right-aligned before it, its controls in one column after, each group set apart from the one before,
/// at the window's margins and width. A row whose first view is nil has no name: it is its group's next line.
NSView *MVSettingsPage(NSArray<NSArray *> *rows);
/// More rows at the foot of such a page, laid out as its own.
void MVSettingsAddRows(NSView *page, NSArray<NSArray *> *rows);
/// A row's name, ending in a colon, right-aligned.
NSTextField *MVSettingsName(NSString *english);
/// What a control does, in small words under it, wrapped to the column.
NSTextField *MVSettingsNote(NSString *english);
/// A checkbox of its name, to its target, by its identifier.
NSButton *MVSettingsBox(NSString *english, NSString *identifier, id target, SEL action);
/// The same for a push button, and a pop-up of its choices.
NSButton *MVSettingsButton(NSString *english, NSString *identifier, id target, SEL action);
NSPopUpButton *MVSettingsPopUp(NSArray<NSString *> *english, NSString *identifier, id target, SEL action);
/// A box's state as a choice is on or off.
void MVSettingsTick(NSButton *box, BOOL on);

/// A pane: made as it is first shown, and set again from what is chosen each time it shows and each time that changes.
@protocol MVSettingsPane <NSObject>
@property(nonatomic, readonly) NSView *view;
- (void)refresh;
@end

@interface MVGeneralSettings : NSObject <MVSettingsPane>
@end
@interface MVWindowSettings : NSObject <MVSettingsPane>
@end
@interface MVTextSettings : NSObject <MVSettingsPane>
@end
/// Figma's token, saved, tested and forgotten, its scopes and the frames kept, as the parent says they stand.
@interface MVFigmaSettings : NSObject <MVSettingsPane>
/// What of its view is still to make, a part a step, for passes of their own ahead of its first show.
- (NSArray<dispatch_block_t> *)partsAhead;
@end
/// What appdyno does for this Mac itself, from the hub: its command in every terminal, and for a copy run by npm its trace
/// tools and its own update.
NS_SWIFT_UI_ACTOR
@interface MVMacSettings : NSObject <MVSettingsPane>
- (void)heard:(NSDictionary *)run;
/// For a test: where a terminal finds the command, in place of /usr/local/bin.
@property(class, nonatomic, copy, nullable) NSString *link;
@end

NS_ASSUME_NONNULL_END
