// A goal's steps beside the device it is followed on. Each ticks by what the parent reads on the device and in the goal's
// folder, never by a click here: a step's button asks the parent to do it, as an agent would, and another opens the pane
// a person does it in.
#import "Paths.h"
#import "RunPage.h"
#import "Window.h"
#import "Words.h"

static const double kMargin = 14;
/// Steps that are done again by their button once done: a replay, two runs, the page written anew and opened.
static NSString *const kAgain = @"replay twice bundle";

/// The Inspector's pane a step opens, by the parent's name for it, with the words on its button.
static NSDictionary<NSString *, NSArray *> *panes(void) {
  return @{@"apps": @[@(MVPaneApps), @"Open Apps"],
           @"flow": @[@(MVPaneFlow), @"Open Recording"],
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
  /// Its page opens once the step that writes it has been under way and is done: 1 asked, 2 seen under way.
  NSInteger _opening;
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
    BOOL doing = [step[@"id"] isEqual:view[@"doing"]];
    NSMutableArray<NSString *> *lines = [NSMutableArray array];
    if (doing) [lines addObject:MVWord(@"Under way…")];
    if ([step[@"said"] length]) [lines addObject:MVSentence(step[@"said"])];
    else if (now) [lines addObject:MVSentence(step[@"why"] ?: @"")];
    if (now && [step[@"seen"] isKindOfClass:NSDictionary.class]) [lines addObject:seenLine(step[@"seen"])];
    // a command is the person's own words to take: said as it is
    if (!done && [step[@"command"] length]) [lines addObject:step[@"command"]];
    NSString *title = MVWord(step[@"title"] ?: @"");
    NSMutableDictionary *item = [@{@"title": optional ? MVFormat(@"%@ (optional)", @[title]) : title,
                                   @"state": done ? @"done" : now ? @"now"
                                                                  : @"later",
                                   @"detail": [lines componentsJoinedByString:@"\n"]} mutableCopy];
    NSMutableArray<NSView *> *buttons = [NSMutableArray array];
    NSString *id = step[@"id"] ?: @"";
    BOOL again = [[kAgain componentsSeparatedByString:@" "] containsObject:id];
    if ([step[@"act"] length] && (!done || again)) {
      NSButton *act = now ? MVPlacePrimary(step[@"act"], [@"step:" stringByAppendingString:id], self, @selector(stepClicked:)) : MVPlaceButton(step[@"act"], [@"step:" stringByAppendingString:id], self, @selector(stepClicked:));
      act.enabled = !view[@"doing"];
      [buttons addObject:act];
    }
    NSArray *pane = done ? nil : panes()[step[@"pane"] ?: @""];
    if (pane) [buttons addObject:MVPlaceButton(pane[1], [@"pane:" stringByAppendingString:id], self, @selector(paneClicked:))];
    if (buttons.count) {
      NSStackView *row = [NSStackView stackViewWithViews:buttons];
      row.spacing = 6;
      item[@"below"] = row;
    }
    if (_opening && [id isEqual:@"bundle"]) {
      if (doing) _opening = 2;
      else if (_opening == 2) {
        _opening = 0;
        if (done) MVOpenPage([view[@"dir"] stringByAppendingPathComponent:@"index.html"]);
      }
    }
    [items addObject:item];
  }
  _items = items;
  [_steps showItems:items];
}

- (nullable NSDictionary *)stepOf:(NSString *)id {
  for (NSDictionary *one in _view[@"steps"])
    if ([one[@"id"] isEqual:id]) return one;
  return nil;
}

/// The parent does the step; a command is copied as it is taken, to a board of its own where the window is kept behind.
- (void)stepClicked:(NSButton *)sender {
  NSString *step = [sender.identifier substringFromIndex:@"step:".length];
  NSString *command = [self stepOf:step][@"command"];
  if (command.length) MVCopyText(command, MVPlaceBoard());
  if ([step isEqual:@"bundle"]) _opening = 1;
  MVEmit(@{@"op": @"hub", @"action": @"path", @"do": @"step", @"serial": _serial ?: @"", @"path": _view[@"path"] ?: @"", @"step": step});
}

- (void)paneClicked:(NSButton *)sender {
  NSArray *pane = panes()[[self stepOf:[sender.identifier substringFromIndex:@"pane:".length]][@"pane"] ?: @""];
  if (pane && self.onPane) self.onPane([pane[0] integerValue]);
}

- (void)showFolder:(id)sender {
  if (_view[@"dir"]) MVOpenOutside(_view[@"dir"]);
}

- (void)closeGoal:(id)sender {
  MVEmit(@{@"op": @"hub", @"action": @"path", @"do": @"close", @"serial": _serial ?: @""});
}

@end
