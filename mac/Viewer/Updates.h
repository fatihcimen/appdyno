// What the hub's window and the app's own process say to each other, each a process of its own: of updates, where the
// app's looks for a release and is what installs one and the window is where a person sees it; and of Settings.
#import <Foundation/Foundation.h>

@class NSAlert;

NS_ASSUME_NONNULL_BEGIN

/// The window asks for a look now.
static NSString *const MVUpdateCheck = @"dev.appdyno.app.checkForUpdates";
/// A look a person asked for, or an install, `version`, began in the app's process, which says what came of it on the
/// hub's window: the window shows it waits until then.
static NSString *const MVUpdateBusy = @"dev.appdyno.app.updateBusy";
/// A person said yes to the release offered, `version`.
static NSString *const MVUpdateInstall = @"dev.appdyno.app.installUpdate";
/// And no: `version` is not offered again by itself.
static NSString *const MVUpdateLater = @"dev.appdyno.app.declineUpdate";
/// What a look found, for the window to show: `title`, `text`, `offer`, the version, where there is one, and `details`,
/// what the command said whole, where a person is told what went wrong in words of their own.
static NSString *const MVUpdateAnswer = @"dev.appdyno.app.updateAnswer";
/// The hub's window has opened: a release found before it heard nothing of it.
static NSString *const MVUpdateWindowUp = @"dev.appdyno.app.windowUp";
/// The app's own preferences, where a person's choice is kept: on unless turned off.
static NSString *const MVAppDomain = @"dev.appdyno.app";
static NSString *const MVUpdatesByItself = @"checkForUpdatesAutomatically";
/// A choice made in Settings, said to the app's other processes as it is made: `key`, `value` where it has one, `pid`.
static NSString *const MVChoiceChanged = @"dev.appdyno.app.choiceChanged";
/// Where a device chosen from the menu bar's item opens: `window`, a window of its own; any other, in the hub.
static NSString *const MVMenuOpensIn = @"menuBarOpensDevicesIn";
/// The menu bar's item asks the hub's window to choose a device, `serial`, and come forward.
static NSString *const MVHubShowDevice = @"dev.appdyno.app.showDevice";
/// And to show Settings.
static NSString *const MVHubShowSettings = @"dev.appdyno.app.showSettings";
/// And to open its sheet for a new emulator.
static NSString *const MVHubNewEmulator = @"dev.appdyno.app.newEmulator";

/// What `appdyno update --check` said, as a person is told it: `title`, `text`, and `offer`, the version, where one is;
/// `latest`, where a newer one is out and this copy cannot have it as it stands; `details`, all it said, where it failed.
NSDictionary<NSString *, NSString *> *MVUpdateWords(NSString *said);
/// What `appdyno update` said as it did not finish, as a person is told it: `title`, `text` and `details`.
NSDictionary<NSString *, NSString *> *MVUpdateFailed(NSString *said);
/// What the command said whole, under the words of `alert`, behind Show Details: nothing where it said nothing.
void MVAlertDetails(NSAlert *alert, NSString *_Nullable details);
/// Cancel for an alert, added after its act, before which it then stands, with Escape its key. AppKit gives a button that
/// key and that place by the title Cancel in English alone: added first, in Turkish it stood where the act does.
void MVAlertCancel(NSAlert *alert, NSString *name);

NS_ASSUME_NONNULL_END
