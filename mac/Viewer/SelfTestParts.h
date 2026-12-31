#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// The self test in three parts, each of which may be a process of its own beside the others: its groups need nothing
/// of one another, and in one process, one after another, they took over 8 minutes. `APPDYNO_SELFTEST_PART` names the
/// part, 1 to 3; with none, a process runs all three.

/// The groups after this are of that part.
void MVPartBegins(NSInteger part);
/// Whether this process runs the next group. Each is counted, so that who started the parts sees that none was left out.
BOOL MVPartTakes(void);
/// The run's last line: whether it passed, and of the self test's groups how many it ran.
void MVPartDone(int failed);

/// SelfTestStream.m's: a stream's units told apart, real frames decoded, and what no agent should send.
void MVCheckNals(void);
void MVCheckCodec(BOOL hevc);
void MVCheckBroken(void);

NS_ASSUME_NONNULL_END
