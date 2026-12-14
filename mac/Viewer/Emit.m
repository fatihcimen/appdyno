// What the viewer says to its parent: a JSON line on stdout each, from any thread, named by the stage it is of where a
// process holds more than one device.
#import "Viewer.h"

/// What a view stands in; one not standing anywhere yet answers to its next responder, as an Inspector's pane not shown does.
static NSView *_Nullable holderOf(NSView *view) {
  return view.superview ?: [view.nextResponder isKindOfClass:NSView.class] ? (NSView *)view.nextResponder
                                                                           : nil;
}

NSString *_Nullable MVStageOf(NSView *_Nullable view) {
  for (NSView *above = view; above; above = holderOf(above))
    if ([above conformsToProtocol:@protocol(MVStaged)]) return ((id<MVStaged>)above).stage;
  return nil;
}

void MVEmitFrom(NSView *_Nullable view, NSDictionary *message) {
  NSString *stage = MVStageOf(view);
  if (!stage) return MVEmit(message);
  NSMutableDictionary *tagged = [message mutableCopy];
  tagged[@"stage"] = stage;
  MVEmit(tagged);
}

#ifdef MV_SELFTEST
static void (^gEmitTap)(NSDictionary *message);

void MVTapEmits(void (^_Nullable tap)(NSDictionary *message)) {
  gEmitTap = tap;
}
#endif

void MVEmit(NSDictionary *message) {
#ifdef MV_SELFTEST
  MVProbeEmitted(message);
  if (gEmitTap && !message[@"check"]) return gEmitTap(message);
#endif
  NSData *line = [NSJSONSerialization dataWithJSONObject:message options:0 error:NULL];
  if (!line) return;
  // one line at a time, from whichever thread says it
  static NSLock *out;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    out = [NSLock new];
  });
  [out lock];
  fwrite(line.bytes, 1, line.length, stdout);
  fputc('\n', stdout);
  fflush(stdout);
  [out unlock];
}
