// Settings' checks, its sweep and its speed, and About's, each called from the self test's own lists by one line.
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// About, Check for Updates and Settings, and what a look for a release says.
void MVCheckUpdates(void);
/// Settings' window: its panes by real clicks, and each choice changing what it names.
void MVCheckSettings(void);
/// Its Figma pane, against what the parent would answer.
void MVCheckSettingsFigma(void);
void MVCheckSettingsMac(void);
/// A view of the Settings pane shown, by its name; and a real click on it, which says whether it landed there.
NSView *_Nullable MVSettingsShown(NSString *name);
BOOL MVSettingsClick(NSString *name);
/// Settings opened and each pane switched to, the first time and again, against their budgets.
void MVCheckSettingsSpeed(void);
/// Settings' text size set to Large over the 5,000 requests `MVNetworkManyTimes` timed, against its budget.
void MVJudgeSettingsSized(NSDictionary<NSString *, NSNumber *> *took);
/// Settings' text size chosen with four Network windows of 5,000 requests open, and with a pane in none.
void MVCheckNetworkSized(void);
/// The order in which the parts of a window take it, and a list that waits for its turn.
void MVCheckSizedOrder(void);
/// Each pane of Settings, in the look and language the sweep stands in, Figma's in each state; and the Network pane at
/// the largest text size, in English and light and in Turkish and dark, at 520 pt and at the hub's own size, 1240 pt.
void MVSweepSettings(NSAppearanceName appearance, NSSize size, NSString *variant);

NS_ASSUME_NONNULL_END
