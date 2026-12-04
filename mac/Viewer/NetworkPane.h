// The Network pane's own parts, for the files it is written in: what it holds, and what one file asks of another.
#import "Network.h"
#import "Place.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// The iPhone over Wi-Fi card: a switch, where appdyno's proxy takes the phone on this Mac's network, the QR that pairs
/// it with the steps a person takes on it, and whom it paired. What it asks goes to the pane's parent.
@interface MVPhoneCard : NSObject
- (instancetype)initWithPane:(NSView<MVAsks> *)pane;
- (void)show:(NSDictionary *)phone;
@property(nonatomic, readonly) NSView *view;
/// While a capture runs the steps give their room to its list.
@property(nonatomic) BOOL compact;
/// The QR shown, how many were begun, one for each code, and how long the last took to make, in ms, off the main thread.
@property(nonatomic, readonly, nullable) NSImage *qr;
@property(nonatomic, readonly) NSUInteger made;
@property(nonatomic, readonly) double qrMs;
/// What it says as a person reads it, what is hidden left out.
@property(nonatomic, readonly) NSString *said;
@end

@interface MVNetworkPane () <NSMenuItemValidation, NSMenuDelegate, NSSplitViewDelegate, NSToolbarDelegate, NSWindowDelegate> {
  MVNetworkDetailView *_detailView;
  NSSplitView *_split;
  /// The request chosen has the whole pane; and its parts, as the parent last gave them.
  BOOL _full;
  NSDictionary *_parts;
  NSView *_listCard;
  /// The request a menu was opened on.
  NSString *_menuKey;
  /// The pane's own window, which it fills under a toolbar of its capture's controls, and whether it is open; its
  /// summary in the Inspector, and whether that shows. The pane reads the device while either shows.
  NSWindow *_home;
  BOOL _homeShown, _summaryShown;
  __weak MVNetworkSide *_side;
  /// The card that starts a capture, at a width to read in the middle of the window.
  NSView *_cardPlace, *_rulesPlace;
  /// The toolbar's items by their names, each to stand where what it holds does.
  NSMutableDictionary<NSString *, NSToolbarItem *> *_barItems;
  void (^_onSend)(NSDictionary *message);
  BOOL _watching;
  MVAnswerView *_answer;
  NSStackView *_captureRow, *_cardRows;
  MVAccentButton *_go;
  NSButton *_again, *_bodies;
  MVInk *_dot, *_tortoise;
  NSTextField *_state, *_note, *_cardTitle, *_cardWords;
  NSPopUpButton *_way, *_throttle;
  MVSegments *_sections;
  MVFilterField *_filter;
  MVSymbolButton *_more;
  NSMenu *_menu;
  /// Made as the rules first show, or are asked of; till then what the parent said of them, and the pane's column.
  MVNetworkRules *_rules;
  NSArray<NSDictionary *> *_rulesSaid;
  BOOL _strictSaid, _unmatchedSaid;
  NSStackView *_column;
  MVNetworkTable *_list;
  NSView *_card, *_slack;
  NSTimer *_tick;
  NSArray<MVRow *> *_allRows;
  /// Each list told, counted: rows made off the main thread stand only where no list was told after theirs.
  NSUInteger _toldCount;
  NSArray<NSString *> *_ways;
  NSString *_capturing, *_needs, *_noteSaid, *_unseen, *_proxy, *_wholeKey, *_askedKey, *_cutSays;
  /// The held request whose parts were last asked for, and how: by its key, and real or not.
  NSString *_heldAsked;
  BOOL _onRules, _keeps, _real, _android;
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
  NSUInteger _latest;
  /// How many match of the whole where the op was asked all a person's words, and the whole counted, each host's too.
  NSNumber *_matched;
  NSDictionary *_counts;
  /// Who started the capture and who set its speed, where not this window; whether a rule is another's.
  NSString *_capturedBy, *_throttleBy;
  BOOL _othersRules;
  /// A stop asked for as the window closes, which closes it once answered.
  BOOL _closing;
  /// What was last asked of the op for a person's words, and the wait after their last key.
  NSString *_soughtKey;
  NSTimer *_seeking;
  /// The HAR file the list holds in place of the capture's requests, by its name; nil while it holds the capture's.
  NSString *_har;
  /// An iPhone's card for appdyno's proxy over Wi-Fi, made as the parent first tells of one.
  MVPhoneCard *_phone;
}
@end

/// What the pane says: of the capture in its row, in the card where no request is listed, of a speed, and at its foot.
@interface MVNetworkPane (Says)
- (void)fillSpeeds;
- (void)showThrottle:(NSString *)value;
- (void)throttleChosen:(nullable id)sender;
- (void)sayState;
- (void)sayCard:(nullable NSString *)via;
- (void)foot:(NSDictionary *)m;
@end

/// What a way to capture is called here, by the op's word for it; and what the app made that no way sees, as a line.
NSString *MVNetworkWayTitle(NSString *via);
NSString *_Nullable MVNetworkUnseenLine(NSDictionary *unseen);
/// Whether a capture by this way lists requests as they come, as the probe, a proxy and a Flutter app's own profile do.
BOOL MVNetworkLists(NSString *_Nullable via);

/// What the parent tells it, the list it makes of that, and the request chosen.
@interface MVNetworkPane (Shows)
- (void)showTold;
- (void)listRows;
- (void)sifted;
- (void)showDetail:(nullable NSString *)key;
/// The request chosen's card, made as the first is chosen.
- (MVNetworkDetailView *)detailView;
@end

/// What a person does in it.
@interface MVNetworkPane (Acts)
/// A capture that takes rules, a speed and bodies runs: the probe's, or appdyno's proxy's.
@property(nonatomic, readonly) BOOL probing;
/// Whether a control of the pane's menu acts now: all while the probe's capture runs, Save HAR and Clear List on one kept.
- (BOOL)acts:(NSString *)name;
/// The request listed by that key, where it is.
- (nullable NSDictionary *)entryOf:(nullable NSString *)key;
- (void)followMessages;
- (void)setReal:(BOOL)real;
- (void)send:(NSString *)name;
/// Start or Stop, as its own button would.
- (void)go:(nullable id)sender;
- (void)bodiesChosen:(nullable id)sender;
- (void)openMenu:(nullable id)sender;
- (void)menuChosen:(NSMenuItem *)item;

- (void)sectionChosen:(NSInteger)at;
- (void)readAgain:(nullable id)sender;
- (void)wayChosen:(nullable id)sender;
/// A request chosen by its key, as a click on its row chooses it; the request chosen left; and what is done to one
/// request, by its name.
- (void)chooseRequest:(NSString *)key;
- (void)leave;
- (void)act:(NSString *)name on:(nullable NSString *)key;
- (NSArray<NSAccessibilityCustomAction *> *)actionsOn:(NSString *)key;
/// A button of the detail's head; and the request chosen opened to the whole pane, or back.
- (void)detailAct:(NSString *)name;
/// A held request let go or failed in the card: sent with whether it was shown with real values.
- (void)heldSent:(NSDictionary *)control;
- (void)openFull:(BOOL)full;
@end

/// What a person looks for past the latest the list holds, asked of the op once they stop typing; the requests told
/// and those found, once each; and what the note says of how many match.
@interface MVNetworkPane (Finds)
- (void)seek;
- (void)join;
- (nullable NSString *)cutSays:(NSUInteger)shown narrowed:(BOOL)narrowed;
@end

/// A HAR file a person picks, read in the list and the card as a capture's requests are, and nothing more of it: it
/// takes no rule, sends nothing again and makes nothing. Closed, the list is the capture's again.
@interface MVNetworkPane (Har)
- (void)pickHar;
- (void)openHar:(NSString *)file;
- (void)closeHar;
- (void)showHar:(nullable NSString *)har;
- (void)showHarList:(NSDictionary *)m;
@end

/// The iPhone over Wi-Fi card, under the one that starts a capture.
@interface MVNetworkPane (Phone)
- (void)showPhone:(NSDictionary *)phone;
@end

/// What the pane says and offers, from what it was last told; and the time gone, kept only while it is looked at.
@interface MVNetworkPane (Lays)
- (void)layOut;
- (void)keepTime;
@end

NS_ASSUME_NONNULL_END
