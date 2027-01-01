#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// One row of the table of words.
typedef struct {
  const char *en, *tr;
} MVWordRow;

/// One table, in a file for each of the larger parts.
extern const MVWordRow MVWordTable[], MVWordTableClients[], MVWordTableHelp[], MVWordTableConnect[], MVWordTableDevice[], MVWordTablePanes[], MVWordTableMenus[], MVWordTablePaths[], MVWordTablePool[], MVWordTableNetwork[], MVWordTableAccessibility[], MVWordTableActivity[], MVWordTablePerf[], MVWordTableFlow[], MVWordTableDesign[];
extern const size_t MVWordCount, MVWordCountClients, MVWordCountHelp, MVWordCountConnect, MVWordCountDevice, MVWordCountPanes, MVWordCountMenus, MVWordCountPaths, MVWordCountPool, MVWordCountNetwork, MVWordCountAccessibility, MVWordCountActivity, MVWordCountPerf, MVWordCountFlow, MVWordCountDesign;
/// The Network window's rules, and their form.
extern const MVWordRow MVWordTableRules[];
extern const size_t MVWordCountRules;
/// The timeline at a device's foot.
extern const MVWordRow MVWordTableTimeline[];
extern const size_t MVWordCountTimeline;
/// What a call could not do.
extern const MVWordRow MVWordTableCalls[];
extern const size_t MVWordCountCalls;
/// The Network window where no list stands.
extern const MVWordRow MVWordTableNetworkRoom[];
extern const size_t MVWordCountNetworkRoom;
/// A request's card, and what differs of two.
extern const MVWordRow MVWordTableNetworkCard[];
extern const size_t MVWordCountNetworkCard;
/// The conditions of the Network window's list.
extern const MVWordRow MVWordTableNetworkWhere[];
extern const size_t MVWordCountNetworkWhere;
/// The Inspector's Logs, Data, Views and Apps panes: their waits, searches and what they show.
extern const MVWordRow MVWordTableInspector[];
extern const size_t MVWordCountInspector;

/// Tests, its pages and what its results say.
extern const MVWordRow MVWordTableTests[];
extern const size_t MVWordCountTests;
/// What only a person who hears the window is told.
extern const MVWordRow MVWordTableHeard[];
extern const size_t MVWordCountHeard;

/// Words in the Mac's language: English comes back as it went in, and so does anything the table does not have, such as a name.
NSString *MVWord(NSString *english);
/// A word whose Turkish depends on what it is of, which its row names after it: the body of a `request` is no
/// notification's.
NSString *MVWordFor(NSString *english, NSString *where);
/// The same whatever the Mac's language.
NSString *MVInTurkish(NSString *english);
/// A sentence the parent or a device sent whole, in the Mac's language, with what changes in it kept as it came: an app's
/// name, an element's label, an address. A part with the shape of a sentence of the table, such as a count, is said too.
/// What comes after a comma or ` · ` is said only so, as a label may hold one: words a window joins are its to say.
NSString *MVSentence(NSString *english);
/// What to do about how a stream stands, a row of the table, and on a line of its own how often it was
/// tried, where it was given up on.
NSString *MVFixSaid(NSString *fix);
/// What failed, as the parent said it, and after it what to do, each a sentence of its own.
NSString *MVNoteWords(id _Nullable text, id _Nullable fix);
/// A finding's words, as the parent's checks join them: a measure, then after a comma or a semicolon what keeps it from
/// the whole truth, each part said by its own row where no row holds them whole.
NSString *MVFindingWords(NSString *english);
/// A row, by its English, with what changes put in as it is: a name there may hold anything, a comma too, and is never
/// itself said in another language.
NSString *MVFormat(NSString *english, NSArray<NSString *> *values);
/// Who asks for a person, by the name of its client, or as an agent where it gave none.
NSString *MVNeedsYou(NSString *_Nullable client);
/// For a test: speaks Turkish whatever the Mac's language, or goes back to it.
void MVTestTurkish(BOOL on);
/// Whether this process says its words in Turkish.
BOOL MVTurkish(void);
/// Words begun as a sentence, where the first is no name that keeps its own case, as iOS does.
NSString *MVCapitalized(NSString *words);
/// A sentence said after a colon in another: its first letter small, in the Mac's language.
NSString *MVWithin(NSString *sentence);
/// A number with the Mac's decimal mark, and `%` on the side its language puts it.
NSString *MVPercent(double value);
/// The same for a number with one decimal.
NSString *MVDecimal(double value);
/// Text as a search compares it: no capitals and no marks on its letters, so that `BAŞARISIZ`, `başarısız` and `basarisiz`
/// are one word, and `FAILED` is `failed` in Turkish too, where a capital I is otherwise a dotless one.
NSString *MVFolded(NSString *text);
/// Whether a text holds `folded`, words `MVFolded` gave, as the text folded would: for a list of thousands, each asked at
/// every key a person types, where folding them all takes six times as long. None holds nothing.
BOOL MVHoldsFolded(NSString *_Nullable text, NSString *folded);
/// Whether a text holds each word typed, in whichever order, letters' case and marks aside; with no word typed, it does.
BOOL MVHoldsWords(NSString *text, NSString *words);
/// A number with that many decimals, its mark the Mac's language's.
NSString *MVFigure(double value, int decimals);
/// A count, its thousands set apart as the Mac's language sets them.
NSString *MVCount(NSUInteger count);

NS_ASSUME_NONNULL_END
