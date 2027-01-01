// The layers of a device's screen. Its pictures, a stream's images and a simulator's or an emulator's surfaces alike, go to a
// display layer, which takes them from any thread.
#import "Window.h"

// what replaces the layer's own enqueue and flush needs macOS 14, and these still work
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

void MVLayoutTurned(CALayer *layer, CGSize parent, int turns) {
  BOOL sideways = turns % 2;
  layer.bounds = CGRectMake(0, 0, sideways ? parent.height : parent.width, sideways ? parent.width : parent.height);
  layer.position = CGPointMake(parent.width / 2, parent.height / 2);
  layer.transform = CATransform3DMakeRotation(turns * M_PI_2, 0, 0, 1);
}

/// How long with no picture before the layer's clock stops.
static const double kStillMs = 500;

@implementation MVPictureLayers {
  __weak NSView *_view;
  AVSampleBufferDisplayLayer *_video;
  CALayer *_dim;
  CALayer *_cutout;
  /// The layer's clock, and when it was last given a picture; under the lock of `self`.
  CMTimebaseRef _clock;
  double _lastMs;
  BOOL _stopped, _watching;
}

- (instancetype)initInView:(NSView *)view {
  if ((self = [super init])) {
    _view = view;
    _video = (AVSampleBufferDisplayLayer *)[self fill:[AVSampleBufferDisplayLayer layer]];
    // laid out by hand: a layer turned on its side has no place in its parent's resizing
    _video.autoresizingMask = kCALayerNotSizable;
    _video.videoGravity = AVLayerVideoGravityResizeAspect;
    // a clock of its own, which stops while no picture comes: the layer's ran on, and woke the viewer 60 times a second
    // on a still screen. A picture starts it again before it is given
    if (CMTimebaseCreateWithSourceClock(NULL, CMClockGetHostTimeClock(), &_clock) == noErr) {
      CMTimebaseSetRate(_clock, 0);
      _stopped = YES;
      _video.controlTimebase = _clock;
    }
    _cutout = [self fill:[CALayer layer]];
    _cutout.autoresizingMask = kCALayerNotSizable;
    _cutout.backgroundColor = NSColor.blackColor.CGColor;
    _cutout.hidden = YES;
    // over a past screen too, whose picture has none as the live one has none
    _cutout.zPosition = 5;
    _dim = [self fill:[CALayer layer]];
    _dim.backgroundColor = [NSColor colorWithWhite:0 alpha:0.6].CGColor;
    _dim.hidden = YES;
  }
  return self;
}

- (void)dealloc {
  if (_clock) CFRelease(_clock);
}

- (void)run {
  if (!_clock) return;
  @synchronized(self) {
    _lastMs = MVNowMs();
    if (_stopped) {
      CMTime now = CMClockGetTime(CMClockGetHostTimeClock());
      CMTimebaseSetRateAndAnchorTime(_clock, 1, now, now);
      _stopped = NO;
    }
    if (_watching) return;
    _watching = YES;
  }
  [self stopWhenStillIn:kStillMs];
}

/// One look each half second while pictures come, and none once the clock stops.
- (void)stopWhenStillIn:(double)ms {
  __weak MVPictureLayers *weakSelf = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(ms * NSEC_PER_MSEC)), dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
    MVPictureLayers *layers = weakSelf;
    if (!layers) return;
    double left;
    @synchronized(layers) {
      left = layers->_lastMs + kStillMs - MVNowMs();
      if (left <= 0) {
        CMTimebaseSetRate(layers->_clock, 0);
        layers->_stopped = YES;
        layers->_watching = NO;
      }
    }
    if (left > 0) [layers stopWhenStillIn:left];
  });
}

- (CALayer *)fill:(CALayer *)layer {
  layer.frame = _view.bounds;
  layer.autoresizingMask = kCALayerWidthSizable | kCALayerHeightSizable;
  [_view.layer addSublayer:layer];
  return layer;
}

// from any thread: a display layer takes its pictures as a video's, with no transaction of the main thread's
- (BOOL)showImage:(CVImageBufferRef)image {
  CMVideoFormatDescriptionRef format = NULL;
  if (CMVideoFormatDescriptionCreateForImageBuffer(NULL, image, &format) != noErr) return NO;
  CMSampleTimingInfo timing = {.duration = kCMTimeInvalid, .presentationTimeStamp = CMClockGetTime(CMClockGetHostTimeClock()), .decodeTimeStamp = kCMTimeInvalid};
  CMSampleBufferRef sample = NULL;
  OSStatus status = CMSampleBufferCreateReadyWithImageBuffer(NULL, image, format, &timing, &sample);
  CFRelease(format);
  if (status != noErr) return NO;
  CFMutableDictionaryRef attachments = (CFMutableDictionaryRef)CFArrayGetValueAtIndex(CMSampleBufferGetSampleAttachmentsArray(sample, YES), 0);
  CFDictionarySetValue(attachments, kCMSampleAttachmentKey_DisplayImmediately, kCFBooleanTrue);
  BOOL failed = _video.status == AVQueuedSampleBufferRenderingStatusFailed;
  if (failed) [_video flush];
  [self run];
  [_video enqueueSampleBuffer:sample];
  CFRelease(sample);
  return !failed;
}

- (void)setDimmed:(BOOL)dimmed {
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _dim.hidden = !dimmed;
  [CATransaction commit];
}

- (void)layOut:(CGSize)screen turns:(int)turns cutout:(CGRect)cut {
  MVLayoutTurned(_video, screen, turns);
  BOOL sideways = screen.width > screen.height;
  double high = sideways ? screen.width : screen.height, wide = sideways ? screen.height : screen.width;
  _cutout.hidden = CGRectIsEmpty(cut);
  // the layer's origin is at the bottom left; a turned device has its top at the window's left
  _cutout.frame = sideways ? CGRectMake(cut.origin.y, wide - CGRectGetMaxX(cut), cut.size.height, cut.size.width)
                           : CGRectMake(cut.origin.x, high - CGRectGetMaxY(cut), cut.size.width, cut.size.height);
  _cutout.cornerRadius = MIN(cut.size.width, cut.size.height) / 2;
}

@end
