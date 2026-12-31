// The stream's numbers, which stand in no pane of their own: what the capsule's click shows, from this process each second.
#import "Inspector.h"
#import "Readings.h"
#import "Window.h"
#import "Words.h"

static const double kUsualRate = 60, kSparkHeight = 56;

static NSTextField *caption(NSString *text) {
  return MVText(text, MVStyleSub);
}

static NSTextField *value(void) {
  NSTextField *field = MVText(@"–", MVStyleSub);
  // a stream's values are the device's: its encoder's name and how it mirrors, as the agent says them
  MVHoldContent(field);
  field.font = [NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightRegular];
  field.textColor = MVInkColor();
  field.alignment = NSTextAlignmentRight;
  field.lineBreakMode = NSLineBreakByTruncatingMiddle;
  return field;
}

static NSString *ms(id v) {
  return [v respondsToSelector:@selector(doubleValue)] && [v doubleValue] > 0 ? [NSString stringWithFormat:@"%.1f ms", [v doubleValue]] : @"–";
}

@implementation MVNumbers {
  NSTextField *_fps, *_fpsNote;
  NSMutableDictionary<NSString *, NSTextField *> *_tiles;
  double _lastRate;
  MVSpark *_spark;
  NSDictionary<NSString *, NSTextField *> *_values;
}

- (instancetype)init {
  if ((self = [super init])) {
    _fps = [NSTextField labelWithString:@"–"];
    _fps.font = MVRoundedFont(20, NSFontWeightSemibold);
    _fpsNote = caption(@"waiting for a picture");
    _spark = [MVSpark new];
    _spark.hidden = YES;
    _spark.usual = kUsualRate;
    _spark.translatesAutoresizingMaskIntoConstraints = NO;
    [_spark.heightAnchor constraintEqualToConstant:kSparkHeight].active = YES;
    _tiles = [NSMutableDictionary dictionary];
    NSStackView *tiles = [NSStackView stackViewWithViews:@[[self tile:@"frames" value:@"frames"], [self tile:@"dropped" value:@"dropped"], [self tile:@"latency" value:@"latency"]]];
    tiles.distribution = NSStackViewDistributionFillEqually;
    NSMutableDictionary *values = [NSMutableDictionary dictionary];
    NSView *stream = [self group:@"Stream" rows:@[@[@"source", @"Source"], @[@"mode", @"Mode"], @[@"size", @"Picture"], @[@"mbps", @"Bit rate"], @[@"decode", @"Decode, p95"]] into:values];
    NSView *viewer = [self group:@"Viewer" rows:@[@[@"cpu", @"CPU"], @[@"rss", @"Memory"]] into:values];
    _values = values;
    NSStackView *stack = [NSStackView stackViewWithViews:@[_fps, _fpsNote, _spark, tiles, stream, viewer]];
    stack.orientation = NSUserInterfaceLayoutOrientationVertical;
    stack.alignment = NSLayoutAttributeLeading;
    stack.spacing = 4;
    [stack setCustomSpacing:12 afterView:_fpsNote];
    [stack setCustomSpacing:12 afterView:_spark];
    [stack setCustomSpacing:16 afterView:tiles];
    [stack setCustomSpacing:14 afterView:stream];
    for (NSView *wide in @[_spark, tiles, stream, viewer]) [wide.widthAnchor constraintEqualToAnchor:stack.widthAnchor].active = YES;
    NSView *pane = [NSView new];
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    [pane addSubview:stack];
    [NSLayoutConstraint activateConstraints:@[
      [stack.topAnchor constraintEqualToAnchor:pane.topAnchor
                                      constant:6],
      [stack.leadingAnchor constraintEqualToAnchor:pane.leadingAnchor
                                          constant:4],
      [stack.trailingAnchor constraintEqualToAnchor:pane.trailingAnchor
                                           constant:-4],
    ]];
    _view = pane;
  }
  return self;
}

/// One figure of the three a person came for.
- (NSView *)tile:(NSString *)name value:(NSString *)key {
  NSTextField *number = value();
  number.font = MVRoundedFont(20, NSFontWeightSemibold);
  number.alignment = NSTextAlignmentLeft;
  _tiles[key] = number;
  NSStackView *stack = [NSStackView stackViewWithViews:@[number, caption(name)]];
  stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  stack.alignment = NSLayoutAttributeLeading;
  stack.spacing = 1;
  return stack;
}

/// Rows of a name and a value under a heading, each value kept by its key. A kind of number that comes later, such
/// as the device's own CPU and memory, is one more of these.
- (NSView *)group:(NSString *)title rows:(NSArray<NSArray<NSString *> *> *)rows into:(NSMutableDictionary *)values {
  NSTextField *heading = MVPaneHeading(title);
  NSMutableArray *cells = [NSMutableArray array];
  for (NSArray<NSString *> *row in rows) {
    values[row[0]] = value();
    [cells addObject:@[caption(row[1]), values[row[0]]]];
  }
  NSGridView *grid = [NSGridView gridViewWithViews:cells];
  grid.rowSpacing = 6;
  grid.columnSpacing = 8;
  [grid columnAtIndex:1].xPlacement = NSGridCellPlacementTrailing;
  NSBox *rule = [NSBox new];
  rule.boxType = NSBoxSeparator;
  NSStackView *stack = [NSStackView stackViewWithViews:@[rule, heading, grid]];
  stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  stack.alignment = NSLayoutAttributeLeading;
  stack.spacing = 7;
  [rule.widthAnchor constraintEqualToAnchor:stack.widthAnchor].active = YES;
  [grid.widthAnchor constraintEqualToAnchor:stack.widthAnchor].active = YES;
  return stack;
}

- (void)showStats:(NSDictionary *)s {
  double shown = [s[@"shown"] doubleValue];
  [_spark pass];
  [_spark add:shown];
  // a still screen is a good state, and sends nothing to count
  if (shown > 0) _lastRate = shown;
  _fps.stringValue = shown > 0 ? [NSString stringWithFormat:@"%.0f", shown] : MVWord(@"Still");
  _fpsNote.stringValue = shown > 0 ? @"frames a second" : _lastRate > 0 ? [NSString stringWithFormat:@"last moved at %.0f frames a second", _lastRate]
                                                                        : @"nothing has moved yet";
  _tiles[@"frames"].stringValue = [NSString stringWithFormat:@"%.0f", shown];
  _tiles[@"dropped"].stringValue = [NSString stringWithFormat:@"%@", s[@"dropped"] ?: @0];
  _tiles[@"latency"].stringValue = ms(s[@"captureP50"]);
  _values[@"source"].stringValue = [s[@"source"] length] ? s[@"source"] : @"–";
  _values[@"mode"].stringValue = [s[@"mode"] length] ? s[@"mode"] : @"–";
  _values[@"size"].stringValue = [NSString stringWithFormat:@"%@ × %@", s[@"w"], s[@"h"]];
  _values[@"mbps"].stringValue = [NSString stringWithFormat:@"%.1f Mbit/s", [s[@"mbps"] doubleValue]];
  _values[@"decode"].stringValue = ms(s[@"decodeP95"]);
  _values[@"cpu"].stringValue = [NSString stringWithFormat:@"%.1f %%", [s[@"cpu"] doubleValue]];
  _values[@"rss"].stringValue = [NSString stringWithFormat:@"%.0f MB", [s[@"rssMb"] doubleValue]];
}

@end
