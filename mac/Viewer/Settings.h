// The app's own items of every window's menu, About, Check for Updates and Settings, and Settings' window.
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// Settings' window, a toolbar of panes, General, Window, Text and Figma, and This Mac where the hub is: the app's choices,
/// for every one of its windows.
@interface MVSettings : NSObject
@property(class, readonly) MVSettings *shared;
@property(nonatomic, readonly, nullable) NSWindow *window;
/// The pane shown, or shown last: what the window opens on again.
@property(nonatomic, readonly) NSString *pane;
/// Whether a person is told, unasked, that a device waits for them, as the parent last said: on until it says.
@property(nonatomic, readonly) BOOL noticesOn;
/// Whether an AI may touch other apps than the one it selected, and the home screen, as the parent last said.
@property(nonatomic, readonly) BOOL otherAppsOn;
/// Whether a person is asked before an AI's call loses data or runs a build, as the parent last said: not until it says.
@property(nonatomic, readonly) BOOL askFirstOn;
- (void)show;
/// A pane by its identifier, as its toolbar item shows it: one not known shows nothing new.
- (void)showPane:(NSString *)name;
/// As tall as the pane shown, its top where it stood.
- (void)fit;
/// What the parent says of a run This Mac asked for.
- (void)heardRun:(NSDictionary *)run;
@end

/// What the parent answered an ask of Settings with, from whichever stage asked: taken here, or no answer of Settings.
BOOL MVSettingsHeard(NSDictionary *message);

/// The app's own items of every window's menu, About, Check for Updates and Settings: run from the app, its own process
/// looks for releases, and the hub's window shows what it found.
@interface MVAppItems : NSObject <NSMenuItemValidation>
@property(class, readonly) MVAppItems *shared;
/// Here is something to ask: the app's process, or the hub's `appdyno update --check`.
@property(nonatomic, readonly) BOOL canCheck;
/// The hub is in this process, whose parent runs a command; a device's own window has none.
@property(nonatomic, readonly) BOOL hasHub;
- (void)serveHub:(MVHub *)hub;
/// What the menu bar's item asks of the hub's window, by its note's name: Settings, or a device, `serial`, chosen.
- (void)heardMenuBar:(NSString *)name info:(NSDictionary *)info;
- (void)about:(nullable id)sender;
- (void)checkForUpdates:(nullable id)sender;
- (void)settings:(nullable id)sender;
/// The project's own pages: its guide, its tools, and where to say what went wrong.
- (void)openDocs:(nullable id)sender;
/// What a device's own window can do: it has no hub, whose Help is a page of the app.
- (void)openWindowHelp:(nullable id)sender;
- (void)openTools:(nullable id)sender;
/// What a rule of the Network window does, which the Help menu's search leads to by the word "mock".
- (void)openRulesHelp:(nullable id)sender;
- (void)reportIssue:(nullable id)sender;
/// The hub's: a report of this Mac and the last calls, written by the hub and shown before anything is sent.
- (void)reportProblem:(nullable id)sender;
@end

@interface MVHub (Updates)
/// A look, or an install of `version`, began: the hub's window says it waits until what it came to is shown.
- (void)updateBusy:(nullable NSString *)version;
/// What a look found, on the hub's window: an offer to install, or what it found.
- (void)showUpdate:(NSDictionary *)plain;
/// What the hub's own `appdyno update --check` said.
- (void)heardUpdate:(NSString *)said;
@end

/// Run from the app, which keeps its own process: what looks for releases and installs one.
BOOL MVInTheApp(void);
BOOL MVUpdatesByItselfOn(void);
void MVSetUpdatesByItself(BOOL on);
/// A word to the app's own process; a window kept behind for a test keeps it, for the test to read.
void MVTellApp(NSString *name, NSDictionary *_Nullable info);
NSArray<NSArray *> *MVToldApp(void);
/// What About says: the version, how this copy came and how it is updated.
NSDictionary *MVAboutOptions(void);

NS_ASSUME_NONNULL_END
