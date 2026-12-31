// What NetProbe.m's protocol and its session are, read into it alone, so that NetProbeHold.h works on the same request:
// what each request holds, and the steps of it that a hold calls. After NetProbeParts.h.
#import <Foundation/Foundation.h>

@class AppdynoNetProtocol;

/// The one session the probe sends through, and whose task is whose request.
@interface AppdynoNetRouter : NSObject <NSURLSessionDataDelegate>
@property(nonatomic, strong) NSURLSession *session;
@property(nonatomic, strong) NSMutableDictionary<NSNumber *, AppdynoNetProtocol *> *owners;
@end

static AppdynoNetRouter *router;

@interface AppdynoNetProtocol : NSURLProtocol
@property(nonatomic, strong) NSURLSessionDataTask *task;
@property(nonatomic, strong) NSDictionary *rule;
@property(nonatomic, copy) NSString *how;
@property(nonatomic, strong) NSData *sent;
@property(nonatomic, strong) NSHTTPURLResponse *answer;
@property(nonatomic, strong) NSMutableData *kept;
@property(nonatomic) BOOL keeps;
@property(nonatomic) double down;
@property(nonatomic) CFAbsoluteTime started;
@property(nonatomic) CFAbsoluteTime due;
@property(nonatomic) int64_t received;
/// Its number in this process, on its first line and its last; the size of what it sends; what the session measured.
@property(nonatomic) int number;
@property(nonatomic) int64_t sentSize;
@property(nonatomic, strong) NSDictionary *timings;
@property(atomic) BOOL stopped;
/// Its last line is written: once, whichever of its ends comes first.
@property(nonatomic) BOOL ended;
/// The loader's own thread and the modes its run loop was in: what it is told, it is told there.
@property(nonatomic, strong) NSThread *loader;
@property(nonatomic, copy) NSArray<NSRunLoopMode> *modes;
/// What the app is still to be told, each with the time it is due.
@property(nonatomic, strong) NSMutableArray<NSArray *> *waiting;
/// A rule's failure once the server has answered, `stall` or `cut`; the bytes still let through before a cut.
@property(nonatomic, copy) NSString *failing;
@property(nonatomic) int64_t left;
/// The end the probe gave it, in place of its task's: a stall's, or a cut's.
@property(atomic, strong) NSError *ending;
/// A stream of server-sent events: what has come of an event not yet whole.
@property(nonatomic, strong) NSMutableData *events;
/// What the rule changes of the request and its real answer; the answer's body held until it is whole, to change it,
/// or for a hold; and what of the change could not be made, and why.
@property(nonatomic, strong) NSDictionary *change;
@property(nonatomic, strong) NSMutableData *holding;
@property(nonatomic, copy) NSString *unset;
/// The status the server answered with, and whether a hold was told to fail it: a last line says whose its end is.
@property(nonatomic) NSInteger served;
@property(nonatomic) BOOL failedByHold;
/// The rule that asks what the body holds, which could not be read.
@property(nonatomic, copy) NSString *unasked;
/// The request as a hold let it go, where it changed it: what its last line says was sent.
@property(nonatomic, copy) NSURLRequest *asSent;

/// Runs `step` once what came before it has reached the app and `bytes` more have passed the link down.
- (void)pace:(NSUInteger)bytes then:(void (^)(void))step;
/// The answer told to the app, once what came before it has; a stall's held from there.
- (void)tellAnswer:(NSURLResponse *)response;
- (void)loaded:(NSData *)data;
/// The request's line in the log, its headers and bodies beside it where they are kept, and its end told to the app.
- (void)finish:(NSError *)error;
@end
