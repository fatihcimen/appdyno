// A goal's steps beside the device it is followed on. Each ticks by what the parent reads on the device and in the goal's
// folder, never by a click here: a step's button opens the pane that does it, and tells the parent it was asked for.
#import "Paths.h"
#import "Window.h"
#import "Words.h"

static const double kMargin = 14;

/// The Inspector's pane a step opens, by the parent's name for it, with the words on its button.
static NSDictionary<NSString *, NSArray *> *panes(void) {
  return @{@"apps": @[@(MVPaneApps), @"Open Apps"],
           @"flow": @[@(MVPaneFlow), @"Open Flows"],
           @"perf": @[@(MVPanePerf), @"Open Performance"]};
}

/// Whether what a step names is seen on this kind of device in a run that is written down, and when.
static NSString *seenLine(NSDictionary *seen) {
  NSString *what = MVWord(seen[@"what"] ?: @"");
  if ([seen[@"verified"] boolValue]) return MVFormat(@"%@: verified on this kind of device, %@", @[what, seen[@"date"] ?: @""]);
  return MVFormat(@"%@: supported, not yet run on this kind of device", @[what]);
}

/// Its page starts at its top.
@interface MVPathPage : NSView
@end

@implementation MVPathPage
- (BOOL)isFlipped {
  return YES;
}
@end

@implementation MVPathPane {
  NSTextField *_title, *_folder;
  NSButton *_show;
  MVStepper *_steps;
  NSDictionary *_view;
  NSString *_serial;
  NSArray<NSDictionary *> *_items;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _title = MVParagraph(@"", MVStyleTitle);
    _folder = MVCodeText(@"");
    _show = MVPlaceButton(@"Show Folder", @"goalFolder", self, @selector(showFolder:));
    NSStackView *buttons = [NSStackView stackViewWithViews:@[_show, MVPlaceButton(@"Close Goal", @"closeGoal", self, @selector(closeGoal:))]];
    buttons.spacing = 8;
    _steps = MVNewStepper();
    NSStackView *column = MVPlaceColumn(@[_title, _folder, buttons, MVCard(_steps, 6)], 10);
    NSScrollView *scroll = [NSScrollView new];
    scroll.drawsBackground = NO;
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;
    MVPathPage *page = [MVPathPage new];
    for (NSView *part in @[scroll, page, column]) part.translatesAutoresizingMaskIntoConstraints = NO;
    [page addSubview:column];
    scroll.documentView = page;
    [self addSubview:scroll];
    NSClipView *clip = scroll.contentView;
    [NSLayoutConstraint activateConstraints:@[
      [scroll.topAnchor constraintEqualToAnchor:self.safeAreaLayoutGuide.topAnchor],
      [scroll.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [scroll.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
      [scroll.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
      [page.topAnchor constraintEqualToAnchor:clip.topAnchor],
      [page.leadingAnchor constraintEqualToAnchor:clip.leadingAnchor],
      [page.trailingAnchor constraintEqualToAnchor:clip.trailingAnchor],
      [column.topAnchor constraintEqualToAnchor:page.topAnchor
                                       constant:kMargin],
      [column.leadingAnchor constraintEqualToAnchor:page.leadingAnchor
                                           constant:kMargin],
      [column.trailingAnchor constraintEqualToAnchor:page.trailingAnchor
                                            constant:-kMargin],
      [column.bottomAnchor constraintEqualToAnchor:page.bottomAnchor
                                          constant:-kMargin],
    ]];
  }
  return self;
}

- (NSArray<NSDictionary *> *)items {
  return _items ?: @[];
}

- (void)show:(nullable NSDictionary *)view serial:(NSString *)serial {
  _view = view;
  _serial = serial;
  if (!view) return;
  _title.stringValue = view[@"title"] ?: @"";
  _folder.stringValue = [view[@"dir"] ?: @"" stringByAbbreviatingWithTildeInPath];
  // the folder is made by the first step that writes in it
  _show.hidden = ![NSFileManager.defaultManager fileExistsAtPath:view[@"dir"] ?: @""];
  NSMutableArray<NSDictionary *> *items = [NSMutableArray array];
  BOOL nowGiven = NO;
  for (NSDictionary *step in [view[@"steps"] isKindOfClass:NSArray.class] ? view[@"steps"] : @[]) {
    BOOL done = [step[@"done"] boolValue], optional = [step[@"optional"] boolValue];
    // the first not done is the one to do now; one that may be left out never is
    BOOL now = !done && !optional && !nowGiven;
    nowGiven = nowGiven || now;
    NSMutableArray<NSString *> *lines = [NSMutableArray array];
    if ([step[@"said"] length]) [lines addObject:MVSentence(step[@"said"])];
    else if (now) [lines addObject:MVSentence(step[@"why"] ?: @"")];
    if (now && [step[@"seen"] isKindOfClass:NSDictionary.class]) [lines addObject:seenLine(step[@"seen"])];
    NSString *title = MVWord(step[@"title"] ?: @"");
    NSMutableDictionary *item = [@{@"title": optional ? MVFormat(@"%@ (optional)", @[title]) : title,
                                   @"state": done ? @"done" : now ? @"now"
                                                                  : @"later",
                                   @"detail": [lines componentsJoinedByString:@"\n"]} mutableCopy];
    NSArray *pane = done ? nil : panes()[step[@"pane"] ?: @""];
    if (pane) item[@"below"] = MVPlaceButton(pane[1], [@"step:" stringByAppendingString:step[@"id"] ?: @""], self, @selector(stepClicked:));
    [items addObject:item];
  }
  _items = items;
  [_steps showItems:items];
}

- (void)stepClicked:(NSButton *)sender {
  NSString *step = [sender.identifier substringFromIndex:@"step:".length];
  for (NSDictionary *one in _view[@"steps"])
    if ([one[@"id"] isEqual:step] && panes()[one[@"pane"]] && self.onPane) self.onPane([panes()[one[@"pane"]][0] integerValue]);
  MVEmit(@{@"op": @"hub", @"action": @"path", @"do": @"step", @"serial": _serial ?: @"", @"path": _view[@"path"] ?: @"", @"step": step});
}

- (void)showFolder:(id)sender {
  if (_view[@"dir"]) MVOpenOutside(_view[@"dir"]);
}

- (void)closeGoal:(id)sender {
  MVEmit(@{@"op": @"hub", @"action": @"path", @"do": @"close", @"serial": _serial ?: @""});
}

@end
