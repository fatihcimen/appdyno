// Where the app and its windows keep what a person chose, and where a test's run keeps it instead.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// This process's own: a window's, or the app's in its own process. A test's run's domain where APPDYNO_DEFAULTS names one.
NSUserDefaults *MVDefaults(void);
/// The app's own, from a window: where Settings keeps the switch the app's process reads.
NSUserDefaults *MVAppDefaults(void);
/// A test's run: nothing the system keeps by the app's id is written either, such as a window's frame.
BOOL MVDefaultsAreATest(void);
/// The name of the app's own domain, or a test's run's: what the app's windows in other processes are heard within.
NSString *MVDefaultsDomain(void);
/// The languages of this process, before anything asks for the Mac's. A window takes those chosen for Appdyno alone in
/// System Settings, which macOS keeps by the app's id, and the window's is another. With no window it is English: what
/// macOS says of a movie it could not write is then an agent's or a terminal's to read.
void MVTakeLanguages(BOOL windowless);

NS_ASSUME_NONNULL_END
