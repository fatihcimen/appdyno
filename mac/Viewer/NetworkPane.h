// The Network pane's own parts, for the files it is written in: what it holds, and what one file asks of another.
#import "EmptyState.h"
#import "NetworkScope.h"
#import "Place.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// The width a card in the pane's middle is read at: the one that starts a capture, and the iPhone's under it.
static const double kCardWide = 560;

/// What a HAR file does not take, where a deed on one of its requests is off: what it needs, or the window that can.
static NSString *const kHarOnly = @"A HAR file is read-only. Repeating and pausing require an active capture.";
static NSString *const kHarNoRule = @"To mock an answer from this file, open it in a device's Network window.";

/// The iPhone over Wi-Fi card: a switch, where appdyno's proxy takes the phone on this Mac's network, the QR that pairs
/// it with the steps a person takes on it, and whom it paired. What it asks goes to the pane's parent.
@interface MVPhoneCard : NSObject
- (instancetype)initWithPane:(NSView<MVAsks> *)pane;
- (void)show:(NSDictionary *)phone;
@property(nonatomic, readonly) NSView *view;
/// While a capture runs the steps give their room to its list, and it stands as wide as the list.
@property(nonatomic) BOOL compact;
/// Paired, it stands as one line, its details folded under it till a person opens them.
@property(nonatomic, readonly) BOOL folded;
/// The QR shown, how many were begun, one for each code, and how long the last took to make, in ms, off the main thread.
@property(nonatomic, readonly, nullable) NSImage *qr;
@property(nonatomic, readonly) NSUInteger made;
@property(nonatomic, readonly) double qrMs;
/// What it says as a person reads it, what is hidden left out.
@property(nonatomic, readonly) NSString *said;
@end

@class MVNetworkRequestWindow;

@interface MVNetworkPane () <NSMenuItemValidation, NSMenuDelegate, NSSplitViewDelegate, NSToolbarDelegate, NSWindowDelegate> {
  MVNetworkDetailView *_detailView;
  /// The card made ahead of the first request opened, as a capture's rows first show: out of the window, and not laid
  /// out, till that request takes it; and whether it was asked for, once. And whether a long list's rows are a pass away.
  MVNetworkDetailView *_cardAhead;
  BOOL _cardAsked, _rowsDue;
  NSSplitView *_split;
  /// The parts of the request chosen, as the parent last gave them.
  NSDictionary *_parts;
  /// Requests opened in windows of their own, by their keys; and the window whose copy was asked for last, which says
  /// it was copied.
  NSMutableDictionary<NSString *, MVNetworkRequestWindow *> *_windows;
  __weak NSWindow *_copyIn;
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
  NSButton *_bodies, *_anew;
  NSTextField *_note, *_cardTitle, *_cardWords;
  /// What the capture is doing, in words; and the app it is of, where the parent names it.
  NSString *_stands, *_app;
  NSPopUpButton *_way;
  MVBarPopUp *_throttle;
  /// The toolbar stands on its window as it was made: what changes of it after is a person's.
  BOOL _barStands;
  /// What stands over the list: which requests, how many and in which order; and under it what more there is to say of it.
  MVNetworkScope *_scope;
  NSView *_listHead;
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
  NSButton *_unfilter;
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
  NSArray<NSDictionary *> *_past;
  /// A capture starts once the save of those is answered.
  BOOL _startsSaved;
  NSUInteger _latest;
  /// How many match of the whole where the parent knows all a person's words, and the whole counted, each host's too.
  NSNumber *_matched;
  NSDictionary *_counts, *_acts;
  /// Who started the capture and who set its speed, where not this window; whether a rule is another's.
  NSString *_capturedBy, *_throttleBy;
  BOOL _othersRules;
  /// A stop asked for as the window closes, which closes it once answered.
  BOOL _closing;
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
  /// An iPhone's card for appdyno's proxy over Wi-Fi, made as the parent first tells of one.
  MVPhoneCard *_phone;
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
- (void)act:(NSString *)name on:(nullable NSString *)key in:(nullable NSWindow *)window;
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

/// What a person keeps of the requests, and saves of them.
@interface MVNetworkPane (Keep)
/// Those kept, as a list says them, which none of is where it names none; and told by themselves, beside the list that stands.
- (void)takePins:(NSDictionary *)m;
- (void)showPins:(NSDictionary *)m;
/// The requests a deed on one of them is of: every one chosen where it is among them, else it alone. And one of those
/// that ended, where any did.
- (NSArray<NSString *> *)deedKeys:(nullable NSString *)key;
/// Whether each of them is kept.
- (BOOL)holds:(NSArray<NSString *> *)keys;
- (nullable NSString *)endedOf:(nullable NSString *)key;
/// A deed's words, which for one kept say that it is let go.
- (NSString *)titleOf:(NSString *)name on:(nullable NSString *)key;
/// Those a deed on that request is of kept, or every one chosen with none named, or let go where each of them is kept already.
- (void)turnKept:(NSArray<NSString *> *)keys;
- (void)saveSome:(NSArray<NSString *> *)keys on:(nullable NSWindow *)window;
/// A capture started, asked first where it lets go of what is kept: saved, as a person chose there, it starts once that is
/// `answered` well.
- (void)askStart;
- (void)answered:(NSDictionary *)m;
@end

/// The rules, in the card's place beside the list.
@interface MVNetworkPane (Rules)
/// A capture that takes rules runs, whatever file the list holds in its place.
@property(nonatomic, readonly) BOOL takesRules;
/// The rules beside the list, or the card again, as ⌥⌘L turns them: a form a person changed is asked for first.
- (void)turnRules;
- (void)openRules;
- (void)closeRules;
/// What stands beside the list, or under it: the rules, or the card of the request chosen.
@property(nonatomic, readonly, nullable) NSView *beside;
/// It stands where it should, as the pane stands; and the rules told the requests listed, their hosts, and why no rule
/// can be set.
- (void)placeRules;
- (void)tellRules;
/// The form of a rule made of a request, as the parent told it.
- (void)fillRule:(NSDictionary *)told;
@end

/// A request in a window of its own, made as a person opens it, which it follows as the list is told again.
@interface MVNetworkPane (Requests)
- (void)openRequest:(NSString *)key;
/// What the parent told of one request, to the windows that show it: whole, its messages, its form to send again.
- (void)tellRequests:(NSDictionary *)m;
/// The parent answered: an editor that sent what it held for the request `key` hears whether it went.
- (BOOL)editorAnswered:(NSDictionary *)answer;
/// Each window's request as the list now has it, its messages followed; asked for whole again, as real values show or hide.
- (void)followRequests;
- (void)askRequests;
- (void)hideReal;
- (void)closeRequests;
- (void)requestClosed:(NSString *)key;
/// The request that key names, as its own window has it where the list no longer does.
- (nullable NSDictionary *)openedEntry:(nullable NSString *)key;
/// A request's address as its card shows it: with real values shown its parts have it whole, and the list never.
- (NSString *)addressShown:(nullable NSString *)key;
/// The windows open, each by its request's key.
@property(nonatomic, readonly) NSDictionary<NSString *, NSWindow *> *requestWindows;
@end

/// A request compared with an earlier one, or with the one chosen beside it, by the parent as an agent's `diff=`
/// compares them, and the difference in its card.
@interface MVNetworkPane (Compare)
/// The request chosen beside the one of that key, where a person chose two; nil where not.
- (nullable NSString *)chosenBeside:(nullable NSString *)key;
/// Compare in the scope bar, there while two are chosen.
- (void)sayCompare;
/// Why that request has nothing to be compared with, in English, or nil where it has.
- (nullable NSString *)whyNotCompared:(NSDictionary *)e key:(nullable NSString *)key;
/// What the request of that key differs by, in the card.
- (void)compareOn:(nullable NSString *)key;
/// A card told what its request can be compared with, and whom to ask.
- (void)setOut:(MVNetworkDetailView *)card key:(NSString *)key entry:(NSDictionary *)entry;
@end

/// A new request, written in the card's place and sent from this Mac.
@interface MVNetworkPane (Writes)
/// Why no new request can be written now, in English; nil where one can.
@property(nonatomic, readonly, nullable) NSString *whyNoNew;
- (void)writeNew;
/// The row a request sent from here made is chosen, as the list with it comes.
- (void)chooseSent;
@end

/// The window's own items in the menu bar while it is key; and Save HAR…, to a file a person names.
@interface MVNetworkPane (Bar)
/// File › Open… while the window or a request's own is key: a HAR file into its list, or a run's report.
- (void)openDocument:(nullable id)sender;
- (void)saveHar;
- (void)saveHarTo:(NSString *)file;
/// A HAR's file, named by a person in a save panel on that window.
- (void)pickHarTo:(NSWindow *)window then:(void (^)(NSString *file))then;
@end

/// What a person looks for past the latest the list holds, asked of the op once they stop typing; the requests told
/// and those found, once each; and what the note says of how many match.
@interface MVNetworkPane (Finds)
- (void)seek;
/// What of a request holds the words the list was searched by, as the parent named it; nil where it was found by its row.
- (nullable NSString *)partFound:(nullable NSString *)key;
- (void)searched:(NSDictionary *)m;
/// The list is of a file, a HAR or a capture kept past its stop, whose headers and bodies a search looks in too.
@property(nonatomic, readonly) BOOL ofFile;
- (void)showInside:(NSDictionary *)m;
/// The list by a filter that changed, what a person had chosen and where they stood kept for when it lets them back.
- (void)relist;
- (void)forgetSearch;
/// What a search found past the list, and how many it says match.
- (void)takeFound:(NSDictionary *)m;
/// Whether each word is in what the row says or in a part of its request, which its aside then names.
- (BOOL)finds:(MVRow *)row words:(NSArray<NSString *> *)words;
- (NSView *)makeNone;
- (void)sayNone:(BOOL)none;
- (void)join;
/// The requests chosen stay in the list though newer ones took their place among the latest told.
- (void)keepChosen;
- (nullable NSString *)cutSays:(NSUInteger)shown narrowed:(BOOL)narrowed;
@end

/// A HAR file a person picks, read in the list and the card as a capture's requests are, and nothing more of it: it
/// takes no rule, sends nothing again and makes nothing. Closed, the list is the capture's again.
@interface MVNetworkPane (Har)
/// A HAR file, or a run's report, from a panel on `window`: File › Open… of the Network window or a request's own.
- (void)pickHarOn:(nullable NSWindow *)window;
- (void)openHar:(NSString *)file;
/// A HAR file or a report dropped on the window opens as one picked does.
- (void)takeDrops;
- (void)closeHar;
/// The parent read the file, or could not: a window of a file alone says why where its list would stand.
- (void)heardOfFile:(NSDictionary *)m;
- (void)showHar:(nullable NSString *)har;
/// Nothing listed, chosen, kept or asked for in the source before is any of the one the list has from here on.
- (void)forgetSource;
- (void)showHarList:(NSDictionary *)m;
@end

/// The iPhone over Wi-Fi card, under the one that starts a capture.
@interface MVNetworkPane (Phone)
- (void)showPhone:(NSDictionary *)phone;
@end

/// What the pane says and offers, from what it was last told.
@interface MVNetworkPane (Lays)
- (void)layOut;
@end

NS_ASSUME_NONNULL_END
