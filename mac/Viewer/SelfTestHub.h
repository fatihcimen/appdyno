// What the hub's self-test checks share: what the hub sent its parent, and the devices and rows it is shown.
#import "HubParts.h"
#import "List.h"

NS_ASSUME_NONNULL_BEGIN

/// Keeps what the hub sends its parent from now on, and is that list.
NSArray<NSDictionary *> *MVHubKeepSaid(void);
/// What the hub asked of the parent by an action, of what was kept.
NSArray<NSDictionary *> *MVHubAsked(NSString *action);
/// The hub's row titled so, if it lists one.
MVRow *_Nullable MVHubRowTitled(MVHub *hub, NSString *title);
/// The list of the sidebar that has that row: the devices' or the places'; the devices' where neither has.
MVList *MVHubListOf(MVHub *hub, NSString *title);
/// A device as the parent says one.
NSDictionary *MVHubDevice(NSString *id, NSString *kind, NSString *state);
/// The first wait that shows under a view, as a row's.
MVWaitView *_Nullable MVHubWaitIn(NSView *view);
/// The sheet that makes a device, and a system it downloads.
void MVCheckHubSheet(void);
void MVCheckHubDownload(void);
/// SelfTestLighter.m's: a light device's single features, as one is made and on one that exists.
void MVCheckLighter(void);
/// What the hub's rows say of a device an agent holds, whole, and Side by Side for those it holds.
void MVCheckHubHeld(void);
/// What the hub's window and its room say of what stands in them, and what VoiceOver hears as a device comes or goes.
void MVCheckHubRoom(void);
/// The hub's sidebar: its order, its marks, its rows, its Phones section, and the way through it by the keys.
void MVCheckHubSidebar(void);
/// SelfTestHubPlaceList.m's: the sidebar's places in a list of their own, and what Network opens.
void MVCheckHubPlaceList(void);
/// SelfTestTitles.m's: the name of a device in the bar, whole where there is room, and the size of each thing beside it.
void MVCheckBarTitles(void);
/// SelfTestHubBar.m's: the hub's bar over its columns, at each width they come and go.
void MVCheckHubBar(void);
/// Each alert's buttons: their order, and what Return and Escape do.
void MVCheckAlerts(void);
/// The same of one alert that stands on a window: `act` is its act's name, and Return is the act's where `returnActs`.
void MVCheckAlertKeys(NSString *name, NSWindow *on, NSString *act, BOOL returnActs);
/// A page's one main act at most, one name for one act, and its words whole.
void MVCheckOneAct(void);
/// SelfTestWelcomeSteps.m's: the welcome's steps, each done where it stands.
void MVCheckWelcomeSteps(void);
/// SelfTestConnectSteps.m's: the names of a phone's steps, all of them from the start.
void MVCheckConnectSteps(MVHub *hub);
/// The commands the rows of Tests run, on the hub Connect a Phone's checks leave.
void MVCheckTools(MVHub *hub);
/// SelfTestHelpOpen.m's: Help asked for from a pane of the device in the room, which it then leads with.
void MVCheckHelpOfOpen(MVHub *hub);
/// The hub's pages: no box round words and one tile alone, Tests' choice, and Help's way to one goal.
void MVCheckHubPages(void);
/// The sidebar's search: its words, what it says where nothing fits, and the device shown beside it.
void MVCheckHubSearch(void);

/// A HAR opened from the hub with no device: a window of the file alone.
void MVCheckHarWindow(void);
/// The hub's places in View, and File's Open Recent.
void MVCheckRecent(void);
/// The app as it opens its hub, kept behind, with what it says to the parent put in `said` till `MVTapEmits(nil)`.
MVApp *MVHubBehind(NSMutableArray<NSDictionary *> *said);

NS_ASSUME_NONNULL_END
