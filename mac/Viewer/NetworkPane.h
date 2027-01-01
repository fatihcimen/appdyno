// The Network pane's own parts, for the files it is written in: what it holds, and what one file asks of another.
#import "EmptyState.h"
#import "NetworkKept.h"
#import "NetworkPhone.h"
#import "NetworkScope.h"
#import "Place.h"
#import "Window.h"
#import "WindowTitle.h"

NS_ASSUME_NONNULL_BEGIN

/// What a HAR file does not take, where a deed on one of its requests is off: what it needs, or the window that can.
static NSString *const kHarOnly = @"A HAR file is read-only. Repeating and pausing require an active capture.";
static NSString *const kHarNoRule = @"To answer a request of this file yourself, open it in a device's Network window.";

@class MVNetworkNote, MVNetworkRequestWindow, MVNetworkRuns, MVNetworkSources, MVNetworkSpread;

@interface MVNetworkPane () <NSMenuItemValidation, NSMenuDelegate, NSSplitViewDelegate, NSToolbarDelegate, NSWindowDelegate> {
  MVNetworkDetailView *_detailView;
  /// The card made ahead of the first request opened, as a capture's rows first show: out of the window, and not laid
  /// out, till that request takes it; and whether it was asked for, once. And whether a long list's rows are a pass away.
  MVNetworkDetailView *_cardAhead;
  BOOL _cardAsked, _rowsDue;
  NSSplitView *_split;
  /// The parts of the request chosen, as the parent last gave them.
  NSDictionary *_parts;
  /// Requests opened in windows of their own, by their keys; and where a copy was asked for last, to say there that it is made.
  NSMutableDictionary<NSString *, MVNetworkRequestWindow *> *_windows;
  __weak NSResponder *_copyAt;
  /// The request a menu was opened on.
  NSString *_menuKey;
  /// The pane's own window, which it fills under a toolbar of its capture's controls, and whether it is open; its
  /// summary in the Inspector, and whether that shows. The pane reads the device while either shows.
  NSWindow *_home;
  NSView *_root;
  BOOL _homeShown, _summaryShown;
  __weak MVNetworkSide *_side;
  /// The name of a window of a HAR file alone; the file asked for last, and why it could not be read, till another is
  /// asked for.
  NSString *_fileAlone, *_asked, *_refused;
  void (^_onClosed)(void);
  /// The room that what starts a capture stands in the middle of.
  NSView *_cardPlace;
  void (^_onSend)(NSDictionary *message);
  BOOL _watching;
  MVAnswerView *_answer;
  NSStackView *_captureRow;
  /// Start under the words that say what a capture does: the window's one filled button.
  MVAccentButton *_begin;
  /// The toolbar's: Start or Stop, Clear List, the rules in the requests' place and back, where the card stands, and More.
  MVBarAct *_go, *_clear, *_ruled, *_compose, *_placed, *_more;
  /// What closes a HAR: no main button, as what the window is for while one is open is reading it.
  MVBarAct *_again, *_shut;
  NSButton *_bodies;
  NSTextField *_note, *_cardTitle, *_cardWords;
  /// What the capture is doing, in words; and the app it is of, where the parent names it.
  NSString *_stands, *_app;
  NSPopUpButton *_way;
  MVBarPopUp *_throttle;
  /// The window's title, at the toolbar's start.
  MVWindowTitle *_titled;
  /// The toolbar stands on its window as it was made: what changes of it after is a person's.
  BOOL _barStands;
  /// What stands over the list: which requests, how many and in which order; and under it what more there is to say of it.
  MVNetworkScope *_scope;
  /// What a person asks of the requests field by field, in a row under it while there is any.
  MVNetworkWhereBar *_conditions;
  MVNetworkSpread *_spread;
  /// A request sent again several times, made as a person first asks for it.
  MVNetworkRuns *_runs;
  NSView *_listHead;
  /// Which requests the list shows, left of it, and its width; the toolbar's button for it, and that a person put it away.
  MVNetworkSources *_sources;
  NSLayoutConstraint *_sourcesWide;
  MVBarAct *_aside;
  BOOL _sourcesAway;
  /// The first request of each endpoint listed, by its key, and the list they are of.
  NSDictionary<NSString *, NSString *> *_firsts;
  NSArray<NSDictionary *> *_firstsOf;
  /// The parent's answer to a request sent again, till the list has the row it made.
  NSDictionary *_sent;
  MVFilterField *_filter;
  NSMenu *_menu;
  /// Made as the rules first show, or are asked of; till then what the parent said of them, and the pane's column.
  MVNetworkRules *_rules;
  NSArray<NSDictionary *> *_rulesSaid;
  BOOL _strictSaid, _unmatchedSaid;
  NSArray<NSString *> *_scenariosSaid;
  NSString *_scenarioSaid;
  NSStackView *_column;
  MVNetworkTable *_list;
  NSView *_slack;
  /// In place of a list where nothing has been captured, and where a search left none: why, and the way on.
  MVEmptyState *_card, *_none;
  NSButton *_unfilter, *_widen;
  /// Why the capture asked for last did not start; and once one waits long for its first request, when that is said.
  NSString *_unstarted;
  NSTimer *_doubts;
  /// A capture was asked for here and is not answered; and this one has listed a request.
  BOOL _asksStart, _listed;
  NSTimer *_tick;
  NSArray<MVRow *> *_allRows;
  /// Each list told, counted: rows made off the main thread stand only where no list was told after theirs.
  NSUInteger _toldCount;
  /// Nil until the device has said how it can be captured.
  NSArray<NSString *> *_ways;
  NSString *_capturing, *_needs, *_noteSaid, *_unseen, *_proxy, *_wholeKey, *_askedKey, *_cutSays;
  /// The one last asked for whole was still waiting for its answer.
  BOOL _askedFlying;
  /// The held request whose parts were last asked for, and how: by its key, and real or not.
  NSString *_heldAsked;
  BOOL _onRules, _keeps, _real, _android;
  /// The request that was chosen as a new one was begun: another chosen since has the card; and the one a rule would take
  /// that Show last brought into sight.
  NSString *_writtenBeside, *_takenShown;
  /// The card under the list, as a person chose; and a rule's form open, with where the line stood as it opened.
  BOOL _under, _formOpen;
  CGFloat _lineBefore;
  /// The capture that ended was the probe's or appdyno's proxy's, and its requests still stand in the list; the one that
  /// runs is appdyno's proxy's, which takes rules, a speed and bodies as the probe's does.
  BOOL _wasProbe, _own;
  /// A capture this window stopped is kept by the parent: its requests stay whole, and Save HAR and Clear List act on it.
  BOOL _kept;
  /// What a socket's messages were last asked for with: the request, its count each way, and a person's words.
  NSString *_messagesAsked;
  NSUInteger _total, _answered;
  NSDate *_since, *_stopped;
  /// What the list holds: the requests told, and those a search found past them. And how many of those told ended.
  NSArray<NSDictionary *> *_entries, *_told, *_found;
  /// The requests a person keeps, by their keys, and those of them the parent's list has no room for.
  NSSet<NSString *> *_pins;
  /// What a person marked, by the requests' keys: a colour's name and a note.
  NSDictionary<NSString *, NSDictionary *> *_marks;
  MVNetworkNote *_noteForm;
  NSArray<NSDictionary *> *_past;
  /// How many of them the capture started last left behind.
  NSUInteger _pinsLeft;
  /// The line over the list while no capture runs; that Stop was pressed here and is not answered; and of the capture the
  /// list is of, who stopped it where that was not this window, and that its headers and bodies went with it.
  MVNetworkKept *_keptLine;
  NSString *_endedBy;
  BOOL _stops, _lost;
  NSUInteger _latest;
  /// How many match of the whole where the parent knows all a person's words, and the whole counted, each host's too.
  NSNumber *_matched, *_others;
  NSDictionary *_counts, *_acts;
  /// Who started the capture and who set its speed, where not this window.
  NSString *_capturedBy, *_throttleBy;
  /// What was last asked of the parent for a person's words, and the wait after their last key.
  NSString *_soughtKey;
  /// What was looked for last in a file or in what was kept of a capture, once it was answered.
  NSString *_foundKey;
  NSTimer *_seeking;
  /// What the parent found in the headers and bodies for the words it was asked: for each word, the part that holds it by
  /// the request's key; how many requests a file left a body out of, and how many a capture keeps only in part.
  NSArray<NSDictionary<NSString *, NSString *> *> *_inside;
  NSString *_insideFor;
  NSUInteger _bare, _partly;
  /// The headers and bodies could not be looked in for those words: the file changed, or none could be read.
  BOOL _unlooked;
  /// When the capture began whose requests the list was last told: one chosen in it is no request of another.
  NSDate *_listSince;
  /// The requests chosen that the filter hid, chosen again as it lets them back, and where the whole list was scrolled.
  NSArray<NSString *> *_hidden;
  NSPoint _widePlace;
  BOOL _narrowed;
  /// The HAR file the list holds in place of the capture's requests, by its name; nil while it holds the capture's.
  NSString *_har;
  /// An iPhone's page for its Wi-Fi, made as the parent tells of one, and the sidebar's foot of it; that an agent may
  /// connect it, under Connect; and the ways the parent told, which Wi-Fi is no one of.
  MVPhonePage *_phone;
  MVPhoneFoot *_foot;
  NSTextField *_agent;
  NSArray<NSString *> *_waysTold;
}
/// The time gone ticks while a person sees the pane, and is said as they come to.
- (void)keepTime;
@end

/// What the pane says: of the capture in its row, in the card where no request is listed, of a speed, and at its foot.
@interface MVNetworkPane (Says)
- (void)fillSpeeds;
- (void)showThrottle:(NSString *)value;
- (void)throttleChosen:(nullable id)sender;
- (void)sayState;
/// When the capture whose requests still stand in the list ended, in words.
@property(nonatomic, readonly, nullable) NSString *stoppedAt;
/// In the room with no list: what a capture by this way does, that its first request is waited for, or why none runs.
- (void)sayCard:(nullable NSString *)via;
/// The mark of what `room` says: a warning where a capture did not start or a file was refused.
- (void)markRoom:(MVEmptyState *)room;
/// Whether the first request is waited for, so that after a while the room says what this capture does not see.
- (void)doubtLater:(BOOL)waits;
/// A capture asked for here was answered: where it did not start, the room says why, and not the foot.
- (void)startAnswered:(NSDictionary *)m;
- (void)foot:(NSDictionary *)m;
@end

/// The window's toolbar: its buttons, told what each does now, and the set of them a person made.
@interface MVNetworkPane (Toolbar)
- (void)makeBar;
- (NSToolbar *)newBar;
- (void)sayBar;
/// Its buttons with their words, or by their marks alone, as the window has the room.
- (void)fitBar;
/// The search in the toolbar, put back where a person took it off or hid the toolbar.
- (void)bringFilter;
- (void)offerGo;
- (void)nameHome;
@end

/// The ways to capture, as the menu they are chosen from names them, each with what it sees.
void MVNetworkFillWays(NSPopUpButton *menu, NSArray<NSString *> *ways, NSString *_Nullable proxy);
/// What a way to capture is called here, by the op's word for it, and in the window's title, where what it does first is
/// not said again; and what the app made that no way sees, as a line.
NSString *MVNetworkWayTitle(NSString *via);
NSString *MVNetworkWayName(NSString *via);
NSString *_Nullable MVNetworkUnseenLine(NSDictionary *unseen);
/// Whether a capture by this way lists requests as they come, as the probe, a proxy and a Flutter app's own profile do.
BOOL MVNetworkLists(NSString *_Nullable via);

/// What the parent tells it, the list it makes of that, and the request chosen.
@interface MVNetworkPane (Shows)
- (void)showTold;
- (void)listRows;
/// How many stand in the list, where that is not all there are.
- (nullable NSString *)listSays:(NSUInteger)shown;
- (void)sifted;
- (void)showDetail:(nullable NSString *)key;
/// The request chosen's card, made as the first is chosen.
- (MVNetworkDetailView *)detailView;
/// A card set to say what the pane knows of what acts: a capture runs, why there are no parts, and real values; and a
/// request asked for whole, as real or not as the pane shows.
- (void)dress:(MVNetworkDetailView *)card;
- (void)askWhole:(NSString *)key;
@end

/// Where the card of the request chosen stands, and the room it and the list have.
@interface MVNetworkPane (Layout)
/// The list with every column at its least, in the window's language, and a scroller that stands beside its rows.
@property(nonatomic, readonly) CGFloat listLeast;
/// The card is under the list: a person put it there, or the window has no room beside the list.
@property(nonatomic, readonly) BOOL cardUnder, roomBeside;
- (void)readLayout;
- (void)turnLayout;
/// An item, or a button's stand-in, that turns it set to say how it stands: whether a person may choose.
- (BOOL)validateLayout:(NSMenuItem *)item;
/// The card given its share as it opens; both kept their least as the window's size changes, the card going under the list
/// or back beside it; and as the text size does, with nothing laid out yet.
- (void)giveRoom;
- (void)keepRoom;
- (void)keepLine;
/// Where the line between the two stands, and it moved there, as far as both have the room they need.
- (CGFloat)lineAt;
- (void)setLine:(CGFloat)at;
- (void)formOpens:(BOOL)opens;
@end

/// What a person does in it.
@interface MVNetworkPane (Acts)
/// Why a deed does not act now on the request of that key, in English, or nil where it does: what every menu, key and
/// button asks; and a deed done on it, asked from a window, which hears what is copied.
- (nullable NSString *)whyOff:(NSString *)name on:(nullable NSString *)key;
- (void)act:(NSString *)name on:(nullable NSString *)key in:(NSResponder *)at;
/// An item of the menu bar's Network menu, on the request chosen; one of File's; and Edit's find in what the card shows.
- (void)deedChosen:(NSMenuItem *)item;
- (void)fileChosen:(NSMenuItem *)item;
- (void)findChosen:(NSMenuItem *)item;
/// A capture that takes rules, a speed and bodies runs: the probe's, or appdyno's proxy's.
@property(nonatomic, readonly) BOOL probing;
/// Whether a socket's messages can be read: of that capture, of one stopped and kept, or of a file.
@property(nonatomic, readonly) BOOL holdsMessages;
/// Whether a control of the pane's menu acts now: all while the probe's capture runs, Save HAR and Clear List on one kept.
- (BOOL)acts:(NSString *)name;
/// The request listed by that key, where it is.
- (nullable NSDictionary *)entryOf:(nullable NSString *)key;
- (void)followMessages;
- (void)setReal:(BOOL)real;
- (void)send:(NSString *)name;
/// Start or Stop, as its own button would.
- (void)go:(nullable id)sender;
/// A capture started by the way chosen, nothing asked first.
- (void)start;
- (void)bodiesChosen:(nullable id)sender;
- (void)openMenu:(nullable id)sender;
- (void)menuChosen:(NSMenuItem *)item;

/// The addresses of the requests chosen, copied.
- (void)copyChosen;
- (void)readAgain:(nullable id)sender;
- (void)wayChosen:(nullable id)sender;
/// A request chosen by its key, as a click on its row chooses it; the request chosen left; and what is done to one
/// request, by its name.
- (void)chooseRequest:(NSString *)key;
- (void)leave;
- (void)act:(NSString *)name on:(nullable NSString *)key;
- (void)act:(NSString *)name value:(NSString *)said on:(nullable NSString *)key;
- (NSArray<NSAccessibilityCustomAction *> *)actionsOn:(MVRow *)row;
/// A deed of the card's head, on the request chosen, or its messages asked for.
- (void)detailAct:(NSString *)name;
/// A held request let go or failed in the card: sent with whether it was shown with real values.
- (void)heldSent:(NSDictionary *)control;
@end

NS_ASSUME_NONNULL_END

#import "NetworkPaneDoes.h"
