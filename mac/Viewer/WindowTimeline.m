// The timeline under a window's device, and the screen it showed at a moment chosen there, over its picture.
#import "Activity.h"
#import "Inspector.h"
#import "NetworkPane.h"
#import "Timeline.h"
#import "WindowParts.h"

static const double kMovesSeconds = 0.25;

@implementation MVWindow (Timeline)

- (MVTimeline *)timeline {
  if (_timeline) return _timeline;
  _timeline = [[MVTimeline alloc] initWithFrame:NSZeroRect];
  _timeline.seen = !_unseen;
  _timeline.hidden = YES;
  __weak MVWindow *weak = self;
  _timeline.onMove = ^{
    [weak timelineMoved];
  };
  _timeline.onMoment = ^(double at, NSValue *touched) {
    [weak lookAt:at touched:touched];
  };
  _timeline.onRequest = ^(NSInteger request) {
    [weak openRequest:request];
  };
  _timeline.onNetwork = ^{
    [weak showPane:MVPaneNetwork];
  };
  _timeline.onProblems = ^{
    [weak showPane:MVPaneActivity];
    [((MVWindow *)weak).inspector.activity showProblems];
  };
  [_stage addSubview:_timeline];
  return _timeline;
}

- (void)setMoments:(MVMoments *)moments {
  _moments = moments;
}

- (nullable MVPastScreen *)pastScreen {
  return _past;
}

/// The device takes another size as the lanes open and close, with no jump; dragged, it follows the pointer.
- (void)timelineMoved {
  if (NSApp.currentEvent.type != NSEventTypeLeftMouseDragged) MVCrossfade(_stage.layer, kCATransition, kMovesSeconds);
  [self layoutPicture];
  [self watchReadings];
}

- (double)timelineRoom {
  return _picture.width > 0 ? self.timeline.room : 0;
}

- (double)timelineTop {
  return _picture.width > 0 ? self.timeline.top : 0;
}

- (void)layOutTimeline {
  // with no picture yet there is no screen to go back to
  BOOL hidden = _picture.width <= 0, came = self.timeline.hidden != hidden;
  _timeline.hidden = hidden;
  [_timeline sit];
  _timeline.past = _past && !_past.hidden && _past.offers;
  // lanes left open have what they show read from the first picture on
  if (came) [self watchReadings];
}

/// The screen as it stood then, or the device again. A moment from before the first one kept has none: the device stays.
- (void)lookAt:(double)at touched:(nullable NSValue *)touched {
  NSImage *screen = at == MVLiveMoment ? nil : [_moments screenAt:at];
  _line.past = screen != nil;
  [self showState];
  if (!screen && !_past) return;
  if (!_past) {
    _past = [[MVPastScreen alloc] initWithFrame:_view.bounds];
    __weak MVWindow *weak = self;
    _past.onLive = ^{
      [weak backToLive];
    };
    [_view addSubview:_past];
  }
  _past.frame = _view.bounds;
  [_past show:screen title:_timeline.title detail:_timeline.detail touched:touched];
  _timeline.past = screen && _past.offers;
}

- (BOOL)looksBack {
  return _timeline && _timeline.moment != MVLiveMoment;
}

- (BOOL)backToLive {
  if (!self.looksBack) return NO;
  [_timeline goLive];
  [_window makeFirstResponder:_view];
  return YES;
}

- (void)openRequest:(NSInteger)request {
  [self showPane:MVPaneNetwork];
  [_inspector.network chooseRequest:@(request).stringValue];
}

@end
