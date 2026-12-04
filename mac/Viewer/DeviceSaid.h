// What the Device pane says to a person: what a choice offers, a language and region by its name, and an answer in
// their words, each condition by its row's title and as its row now reads.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// An Android text scale as a percent: 1.15 is 115, where its double times 100 is 114.99999999999999.
NSString *MVScalePercent(NSString *scale);
/// A setting by the title its row has in the Device pane, `bold_text` as Bold Text; a name it has none for as it is.
NSString *MVConditionTitle(NSString *name);
/// What a choice offers, as the op takes it and as a person reads it: a text size is a size on iOS and a scale on Android.
NSArray<NSArray<NSString *> *> *MVChoicesOf(NSString *name, BOOL android);
/// A foldable's own poses as the op takes them, each in a person's words where it has any: a device lists more than
/// folded and unfolded, and which ones differs by device.
NSArray<NSArray<NSString *> *> *MVFoldChoices(NSArray *poses);
/// The languages and regions a person picks from, each as the op takes it and by its name, in the order of their names.
NSArray<NSArray<NSString *> *> *MVLocales(void);
/// A language and region as the device reads it, `en_TR (languages en-TR, tr-TR)` or `tr-TR,en-US`, by its first tag.
NSString *MVLocaleTag(NSString *read);
/// A tag by its name in the window's language: English (Türkiye), İngilizce (Türkiye).
NSString *MVLocaleName(NSString *tag);
/// A language and region as the device reads it, by its language's name and its region's code: English (US).
NSString *MVLocaleShort(NSString *read);
/// An answer or a line as the op said it, each condition in it by its row's title: `dark_mode` reads as Dark Mode.
NSDictionary *MVDeviceSpoken(NSDictionary *m, NSArray<MVConditionRow *> *rows);
/// What was done, in a person's words, of what was `asked`: the rows changed `before` it and those still changed now,
/// `left`, say what a put back took back. The op's own words stay for what went wrong, each condition by its title.
NSDictionary *MVDeviceDone(NSDictionary *asked, NSDictionary *m, NSArray<MVConditionRow *> *rows, NSSet<NSString *> *before, NSSet<NSString *> *left);

NS_ASSUME_NONNULL_END
