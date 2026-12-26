// The one part every wait of the window is shown with. Its clock and its spinner run only while it stands in a window and
// shows: a wait no one sees costs no pass of the main thread, and a tick says one label again, only where its words changed.
#import "Wait.h"
#import "Place.h"
#import "Words.h"

/// A wait says how long it has taken only past this: a shorter one is over before a number could be read.
static const NSTimeInterval kSaysTimePast = 3;
static const double kSpinSide = 16, kBetween = 6, kUnder = 4;

@implementation MVWaitView {
  NSStackView *_line, *_whole;
  NSProgressIndicator *_spin, *_bar;
  NSTextField *_said, *_time;
  NSTimer *_tick;
}

- (instancetype)initWithStyle:(MVStyle)style widest:(CGFloat)widest {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _part = -1;
    _words = @"";
    // what it waits for may name a device or an app, which its caller has said in the Mac's language around it
    _said = MVWrappedText(@"", style);
    _said.maximumNumberOfLines = 0;
    MVHoldContent(_said);
    MVWrapsAtItsWidth(_said, widest);
    [_said setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    _said.hidden = YES;
    // figures of one width, so that the words beside it stand still as a second turns
    _time = MVContentText(@"", style);
    _time.font = [NSFont monospacedDigitSystemFontOfSize:_said.font.pointSize weight:NSFontWeightRegular];
    _time.textColor = MVQuietColor();
    [_time setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_time setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    _time.hidden = YES;
    _line = [NSStackView stackViewWithViews:@[_said, _time]];
    _line.spacing = kBetween;
    _line.alignment = NSLayoutAttributeCenterY;
    _whole = [NSStackView stackViewWithViews:@[_line]];
    _whole.orientation = NSUserInterfaceLayoutOrientationVertical;
    _whole.alignment = NSLayoutAttributeLeading;
    _whole.spacing = kUnder;
    MVPinEdges(_whole, self);
  }
  return self;
}

MVWaitView *MVNewWait(MVStyle style, CGFloat widest) {
  return [[MVWaitView alloc] initWithStyle:style widest:widest];
}

- (void)dealloc {
  [_tick invalidate];
}

- (void)setWords:(NSString *)words {
  _words = [words copy] ?: @"";
  if (![_said.stringValue isEqual:_words]) _said.stringValue = _words;
  _said.hidden = !_words.length;
  [self indicate];
}

- (void)setPart:(double)part {
  _part = part;
  [self indicate];
}

- (void)setSince:(nullable NSDate *)since {
  // the same wait told again, as a list told anew tells it: its time is said as it was
  if (since == _since || [since isEqual:_since]) return;
  _since = [since copy];
  [self sayTime];
  [self run];
}

- (nullable NSProgressIndicator *)indicator {
  return _part >= 0 ? _bar : _spin;
}

- (BOOL)ticking {
  return _tick != nil;
}

/// The spinner or the bar, whichever says it now, each made the first time it is wanted: a part made ahead of its wait,
/// as a pane's is, makes neither.
- (void)indicate {
  if (!_words.length && !_spin && !_bar) return;
  BOOL known = _part >= 0;
  if (!known && !_spin) {
    _spin = [NSProgressIndicator new];
    _spin.style = NSProgressIndicatorStyleSpinning;
    _spin.controlSize = NSControlSizeSmall;
    _spin.displayedWhenStopped = YES;
    [_spin.widthAnchor constraintEqualToConstant:kSpinSide].active = YES;
    [_spin.heightAnchor constraintEqualToConstant:kSpinSide].active = YES;
    [_line insertArrangedSubview:_spin atIndex:0];
  }
  if (known && !_bar) {
    _bar = [NSProgressIndicator new];
    _bar.style = NSProgressIndicatorStyleBar;
    _bar.indeterminate = NO;
    _bar.minValue = 0;
    _bar.maxValue = 1;
    [_whole addArrangedSubview:_bar];
    [_bar.widthAnchor constraintEqualToAnchor:_whole.widthAnchor].active = YES;
  }
  _spin.hidden = known;
  _bar.hidden = !known;
  if (known) _bar.doubleValue = MIN(_part, 1);
  _spin.accessibilityLabel = _bar.accessibilityLabel = _words;
  [self run];
}

- (void)stopWith:(NSString *)title name:(NSString *)name target:(id)target action:(SEL)action {
  if (_stop) {
    [_line removeArrangedSubview:_stop];
    [_stop removeFromSuperview];
  }
  _stop = MVPlaceButton(title, name, target, action);
  [_line addArrangedSubview:_stop];
}

- (NSString *)elapsed {
  NSTimeInterval gone = _since ? [MVNow() timeIntervalSinceDate:_since] : 0;
  if (gone < kSaysTimePast) return @"";
  long all = (long)gone;
  if (all < 60) return MVFormat(@"%@ s", @[@(all).stringValue]);
  return MVFormat(@"%@ min %@ s", @[@(all / 60).stringValue, @(all % 60).stringValue]);
}

/// Its time said again: the one label that changes as it waits, set only where its words did.
- (void)sayTime {
  NSString *now = self.elapsed;
  if ([_time.stringValue isEqual:now]) return;
  _time.stringValue = now;
  _time.hidden = !now.length;
}

/// Its clock and its spinner run while it shows, and stop as it goes out of sight, hidden itself or under what is hidden,
/// or out of its window. A person who asked for less motion has the spinner standing still, which says a wait as well.
- (void)run {
  BOOL shows = self.window && !self.hiddenOrHasHiddenAncestor;
  BOOL ticks = shows && _since;
  if (ticks && !_tick) {
    __weak MVWaitView *weak = self;
    _tick = [NSTimer timerWithTimeInterval:1
                                   repeats:YES
                                     block:^(__unused NSTimer *timer) {
                                       [weak tick];
                                     }];
    _tick.tolerance = 0.2;
    [NSRunLoop.mainRunLoop addTimer:_tick forMode:NSRunLoopCommonModes];
  } else if (!ticks && _tick) {
    [_tick invalidate];
    _tick = nil;
  }
  if (shows && _part < 0 && MVMoves()) [_spin startAnimation:nil];
  else [_spin stopAnimation:nil];
  if (shows) [self sayTime];
}

/// A second on: what hides an ancestor of it may come with no word to it, and it finds out here, as the Network card's
/// clock does.
- (void)tick {
  if (!self.window || self.hiddenOrHasHiddenAncestor) return [self run];
  [self sayTime];
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  [self run];
}

- (void)viewDidHide {
  [super viewDidHide];
  [self run];
}

- (void)viewDidUnhide {
  [super viewDidUnhide];
  [self run];
}

@end
