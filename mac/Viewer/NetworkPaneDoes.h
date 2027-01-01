// What one file of the Network pane asks of another beyond what it holds, says and lists: what a person keeps and saves
// of the requests, the rules beside them, a request in a window of its own, compared or written, the search past the
// list, a HAR in the list's place, and an iPhone over Wi-Fi.
#import "NetworkPane.h"

NS_ASSUME_NONNULL_BEGIN

/// What a person keeps of the requests, and saves of them.
@interface MVNetworkPane (Keep)
/// Those kept, as a list says them, which none of is where it names none; and told by themselves, beside the list that stands.
- (void)takePins:(NSDictionary *)m;
- (void)showPins:(NSDictionary *)m;
/// What a person marked of them, told with a list and by itself; the mark of one; some given a colour or a note, each
/// without the other; and the note asked for over what it was asked from.
- (void)takeMarks:(NSDictionary *)m;
- (void)showMarks:(NSDictionary *)m;
- (nullable NSDictionary *)markOf:(nullable NSString *)key;
- (void)mark:(NSArray<NSString *> *)keys with:(NSDictionary<NSString *, NSString *> *)mark;
- (void)noteOn:(NSArray<NSString *> *)keys at:(NSView *)view;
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
- (void)saveSome:(NSArray<NSString *> *)keys as:(NSString *)name on:(nullable NSWindow *)window;
@end

/// The rules, in the card's place beside the list.
@interface MVNetworkPane (Rules)
/// A capture that takes rules runs, whatever file the list holds in its place; and a rule or a speed can be set: in that
/// one, or while none runs for the next.
@property(nonatomic, readonly) BOOL takesRules, setsRules;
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
/// A request sent again several times, asked for over what it was asked from.
- (void)repeatSome:(NSDictionary *)entry at:(NSView *)view;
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
/// The same, of a file of any kind, by the name it is offered under.
- (void)pick:(NSString *)name on:(NSWindow *)window then:(void (^)(NSString *file))then;
@end

/// What a person asks of the requests field by field, and what is made of a field of a request they see.
@interface MVNetworkPane (Asks)
/// What in the scope bar a condition is asked from; and why none can be now, in English, nil where one can.
@property(nonatomic, readonly, nullable) NSView *placeToAsk;
@property(nonatomic, readonly, nullable) NSString *whyNoAsk;
/// A set of conditions was kept under a name, or is no more.
- (void)keptChanged;
/// When the capture's requests came, `spread` of what the parent told: the line of it over the list, put away or back
/// from the Network menu, and the keyboard on it.
- (void)takeSpread:(nullable NSDictionary *)told;
- (void)turnSpread;
- (void)focusSpread;
- (BOOL)validateSpread:(NSMenuItem *)item;
/// `networkWhere`, a condition made of the field: a header or a place in a JSON body by its name, with its value.
/// `networkColumn`, a column of the list made of it.
- (void)act:(NSString *)name field:(NSDictionary<NSString *, NSString *> *)field;
@end

/// What a person looks for past the latest the list holds, asked of the op once they stop typing; the requests told
/// and those found, once each; and what the note says of how many match.
@interface MVNetworkPane (Finds)
- (BOOL)leaveSearch:(BOOL)toFound;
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

/// Wi-Fi as a way to capture, by the name the pane gives it: the page that connects an iPhone, which the proxy then is.
extern NSString *const MVNetworkWifi;

/// An iPhone over Wi-Fi: the page that connects it, in the list's place, and the ways to capture with it.
@interface MVNetworkPane (Phone)
- (void)showPhone:(NSDictionary *)phone;
- (void)fillWays;
/// The way chosen, as the menu of them stands; nil where the device has none.
@property(nonatomic, readonly, nullable) NSString *wayNow;
/// What the requests told say of how far the phone is set up; and whether its page stands in the list's place now.
- (void)hearPhone;
- (void)connectPhone;
@property(nonatomic, readonly) BOOL connects;
- (BOOL)validPhone:(NSMenuItem *)item;
- (void)phoneChosen:(NSString *)name;
@end

@interface MVNetworkPane (Lays)
/// What the pane says and offers, from what it was last told.
- (void)layOut;
@end

NS_ASSUME_NONNULL_END
