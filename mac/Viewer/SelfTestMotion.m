// What MVMotion makes of frames made up here: a band of text-like marks that moves as told, over a still background.
#import "Motion.h"
#import "SelfTest.h"

static const int W = 360, H = 780, BandY = 240, BandH = 48;

/// Marks that do not repeat, as letters: a position along the band.
static uint8_t mark(int x, int y) {
  uint32_t n = ((uint32_t)(x / 7) * 7919u + (uint32_t)(y / 7)) * 2654435761u;
  return (n >> 24) > 120 ? 20 : 235;
}

static void paint(uint8_t *frame, int offset, int clipRight) {
  memset(frame, 255, W * H);
  for (int y = BandY; y < BandY + BandH; y++)
    for (int x = 0; x < clipRight; x++) frame[y * W + x] = mark(x + offset + 100000, y);
}

typedef int (^Offset)(double seconds);

static NSDictionary *watched(Offset offset, int clipRight) {
  MVMotion *motion = [[MVMotion alloc] initWithWidth:W height:H];
  uint8_t *frame = malloc(W * H);
  for (int i = 0; i < 180; i++) {
    double seconds = i / 60.0;
    paint(frame, offset(seconds), clipRight);
    [motion addGray:frame atMs:seconds * 1000];
  }
  free(frame);
  return motion.summary;
}

static NSDictionary *only(NSDictionary *summary) {
  NSArray *moves = [summary[@"regions"] filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"kind == 'moves'"]];
  return moves.count == 1 ? moves[0] : nil;
}

static BOOL hasEvent(NSDictionary *region, NSString *kind) {
  for (NSDictionary *e in region[@"events"])
    if ([e[@"kind"] isEqual:kind]) return YES;
  return NO;
}

/// An iPhone's stream has no clock of the device's, and says 0 for every frame: those frames still have a time.
static void checkNoClock(void) {
  MVWatch *watch = [[MVWatch alloc] initWithId:@"clock" ms:100 strip:NO];
  CVPixelBufferRef image = NULL;
  CVPixelBufferCreate(NULL, W, H, kCVPixelFormatType_32BGRA, NULL, &image);
  CVBufferSetAttachment(image, MVCapturedAt, (__bridge CFNumberRef) @0.0, kCVAttachmentMode_ShouldNotPropagate);
  // past a step of what is read, or time stands still for a reason of its own
  for (int i = 0; i < 4; i++) {
    [watch addImage:image turns:0];
    usleep(110000);
  }
  CVPixelBufferRelease(image);
  double ms = [watch.finish[@"summary"][@"ms"] doubleValue];
  MVCheck(@"watch: frames with no time of the device's go by this Mac's clock", ms >= 200, [NSString stringWithFormat:@"%.0f ms", ms]);
}

/// A line of `length` samples with a gap after it, in letters `cell` samples wide, `shift` along: drawn between samples.
static void line(uint8_t *frame, double shift, int length, int gap, int cell) {
  memset(frame, 255, W * H);
  int whole = (int)floor(shift);
  double part = shift - whole;
  for (int y = BandY; y < BandY + 12; y++)
    for (int x = 0; x < W; x++) {
      int at[2] = {(x + whole) % (length + gap), (x + whole + 1) % (length + gap)};
      double seen[2];
      for (int i = 0; i < 2; i++) seen[i] = at[i] < length ? mark(at[i] * 7 / cell, y * 7 / cell) : 255;
      frame[y * W + x] = (uint8_t)(seen[0] * (1 - part) + seen[1] * part);
    }
}

typedef double (^Run)(double seconds);

/// Sixty frames a second, every other tenth of a second `late` ms behind, as a stream's are.
static NSDictionary *lined(Run run, int length, int gap, int cell, double late) {
  MVMotion *motion = [[MVMotion alloc] initWithWidth:W height:H];
  uint8_t *frame = malloc(W * H);
  for (int i = 0; i < 180; i++) {
    double ms = i * 1000 / 60.0 + (i / 6 % 2 ? late : 0);
    line(frame, run(ms / 1000), length, gap, cell);
    [motion addGray:frame atMs:ms];
  }
  free(frame);
  return only(motion.summary);
}

/// What could not be followed, or was not there, did not stand still: only what is seen standing is said to have stopped.
static void checkStops(void) {
  NSDictionary *held = lined(^double(double s) { return s < 1 ? s * 120 : s < 1.6 ? 120
                                                                                  : 120 + (s - 1.6) * 120; }, 1500, 0, 5, 0);
  NSDictionary *stop = [held[@"events"] firstObject];
  MVCheck(@"motion: a line that stands a while is said to have stopped, and when", [held[@"events"] count] == 1 && hasEvent(held, @"stop") && fabs([stop[@"at"] doubleValue] - 1100) < 150, [NSString stringWithFormat:@"%@", held]);

  // thin letters half a sample off match nothing: of 40 samples a second, a step of 112 ms is lost and one of 105 is not
  NSDictionary *thin = lined(^double(double s) { return s * 40; }, 1500, 0, 1, 12);
  MVCheck(@"motion: a line too thin to be followed at each step did not stop", thin && [thin[@"events"] count] == 0, [NSString stringWithFormat:@"%@", thin]);
  MVCheck(@"motion: and its speed is of the steps it was followed in", fabs([thin[@"speed"] doubleValue] * W - 40) < 5, [NSString stringWithFormat:@"%.1f", [thin[@"speed"] doubleValue] * W]);

  // a small line on a wide screen: an iPhone Duo's, held open, jumped 25.8 samples in one step and 26.5 in another
  for (double by = 20; by < 21; by += 0.25) {
    NSDictionary *leapt = lined(^double(double s) { return s * 40 + (s > 1.2 ? by : 0); }, 1500, 0, 1, 0);
    MVCheck(@"motion: a thin line's jump is said wherever between two samples it ends", hasEvent(leapt, @"jump"), [NSString stringWithFormat:@"by %.2f: %@", by, leapt]);
  }

  NSDictionary *gone = lined(^double(double s) { return s * 240; }, 260, 380, 5, 0);
  MVCheck(@"motion: a gap that passes between two ends of a line is no event", gone && [gone[@"events"] count] == 0, [NSString stringWithFormat:@"%@", gone]);
}

/// A band that runs left on a screen on its side; `turned` of its frames come before the word that it stands so.
static NSDictionary *watchedOnItsSide(int turned) {
  const int across = 2400, down = 1080;
  MVWatch *watch = [[MVWatch alloc] initWithId:@"side" ms:1000 strip:NO];
  for (int i = 0; i < turned + 12; i++) {
    CVPixelBufferRef image = NULL;
    CVPixelBufferCreate(NULL, across, down, kCVPixelFormatType_32BGRA, NULL, &image);
    CVPixelBufferLockBaseAddress(image, 0);
    uint8_t *to = CVPixelBufferGetBaseAddress(image);
    size_t row = CVPixelBufferGetBytesPerRow(image);
    for (int y = 0; y < down; y++)
      for (int x = 0; x < across; x++) memset(to + y * row + x * 4, y >= 360 && y < 432 ? mark(x / 3 + i * 7 + 1000, y / 3) : 255, 4);
    CVPixelBufferUnlockBaseAddress(image, 0);
    CVBufferSetAttachment(image, MVCapturedAt, (__bridge CFNumberRef) @(1000 + i * 110.0), kCVAttachmentMode_ShouldNotPropagate);
    [watch addImage:image turns:i < turned ? 1 : 0];
    CVPixelBufferRelease(image);
  }
  return watch.finish[@"summary"];
}

/// It is read as finely as upright: its short side has the samples an upright one's has.
static void checkOnItsSide(void) {
  const int down = 1080;
  NSDictionary *band = only(watchedOnItsSide(0));
  MVCheck(@"watch: a screen on its side is read as finely as upright", band && [band[@"h"] doubleValue] * down <= 80 && fabs([band[@"y"] doubleValue] * down - 360) <= 8, [NSString stringWithFormat:@"%@", band]);
  NSDictionary *late = watchedOnItsSide(4);
  band = only(late);
  MVCheck(@"watch: a screen that turns under it is read anew from there", [late[@"frames"] intValue] == 12 && [band[@"axis"] isEqual:@"x"] && fabs([band[@"y"] doubleValue] * down - 360) <= 8, [NSString stringWithFormat:@"%@", late]);
}

void MVTestMotion(void) {
  checkNoClock();
  checkStops();
  checkOnItsSide();
  NSDictionary *smooth = only(watched(^int(double s) { return (int)(s * 120); }, W));
  double speed = [smooth[@"speed"] doubleValue] * W;
  MVCheck(@"motion: a smooth band is one region, moving left at its speed", smooth && [smooth[@"sign"] intValue] < 0 && [smooth[@"axis"] isEqual:@"x"] && fabs(speed - 120) < 12, [NSString stringWithFormat:@"%@", smooth]);
  MVCheck(@"motion: smooth has nothing to report", [smooth[@"events"] count] == 0, [NSString stringWithFormat:@"%@", smooth[@"events"]]);
  MVCheck(@"motion: its place is the band's", fabs([smooth[@"y"] doubleValue] * H - BandY) <= 24 && [smooth[@"h"] doubleValue] * H <= BandH + 48, nil);

  NSDictionary *jumps = only(watched(^int(double s) { return (int)(s * 120) + (s > 1.2 ? 30 : 0); }, W));
  NSDictionary *jump = [jumps[@"events"] firstObject];
  MVCheck(@"motion: a jump is said, and when", hasEvent(jumps, @"jump") && fabs([jump[@"at"] doubleValue] - 1200) < 200, [NSString stringWithFormat:@"%@", jumps[@"events"]]);

  NSDictionary *back = only(watched(^int(double s) { return s > 1 && s < 1.5 ? (int)(120 - (s - 1) * 120) : s >= 1.5 ? (int)(60 + (s - 1.5) * 120)
                                                                                                                     : (int)(s * 120); }, W));
  MVCheck(@"motion: running backwards is said", hasEvent(back, @"back"), [NSString stringWithFormat:@"%@", back[@"events"]]);

  NSDictionary *cut = only(watched(^int(double s) { return (int)(s * 120); }, 216));
  MVCheck(@"motion: a clipped band ends where it is clipped", cut && ([cut[@"x"] doubleValue] + [cut[@"w"] doubleValue]) * W <= 240, [NSString stringWithFormat:@"%@", cut]);

  MVMotion *noise = [[MVMotion alloc] initWithWidth:W height:H];
  uint8_t *frame = malloc(W * H);
  for (int i = 0; i < 60; i++) {
    arc4random_buf(frame, W * H);
    [noise addGray:frame atMs:i * 16.7];
  }
  free(frame);
  MVCheck(@"motion: every tile changing is noise, and says so", [noise.summary[@"noisy"] boolValue], nil);

  MVMotion *still = [[MVMotion alloc] initWithWidth:W height:H];
  uint8_t *quiet = malloc(W * H);
  paint(quiet, 0, W);
  for (int i = 0; i < 60; i++) [still addGray:quiet atMs:i * 16.7];
  free(quiet);
  MVCheck(@"motion: a still screen has no regions", [still.summary[@"regions"] count] == 0, nil);
}
