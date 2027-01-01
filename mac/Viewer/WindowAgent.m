// The agents on a window's device: the ring says one is at work, and a strip at the device's foot who it is and what it did,
// with the device taken over there and handed back.
#import "Activity.h"
#import "AgentStrip.h"
#import "Inspector.h"
#import "Toast.h"
#import "WindowParts.h"

static const double kComesSeconds = 0.25;

@implementation MVWindow (Agent)

- (void)showAgent:(NSDictionary *)message {
  _line.driven = [message[@"driving"] boolValue];
  [_line.driven ? self.madeStrip : _agent setHere:_line.driven client:message[@"client"] app:message[@"app"]];
  [self showState];
}

- (void)addActivity:(NSDictionary *)call {
  [_inspector addActivity:call];
  [_agent showCalls:call];
}

- (void)showApps:(NSDictionary *)message {
  [_inspector showApps:message];
  _apps = message;
  [_agent showApps:message];
}

- (void)showTaken:(NSDictionary *)message {
  _line.taken = [message[@"on"] boolValue];
  [self.madeStrip showTaken:message];
  [self showState];
}

- (void)showNotes:(NSDictionary *)message {
  [self.madeStrip showNotes:message];
}

@end

@implementation MVWindow (AgentStrip)

- (nullable MVAgentStrip *)agentStrip {
  return _agent;
}

- (MVAgentStrip *)madeStrip {
  if (_agent) return _agent;
  _agent = [[MVAgentStrip alloc] initWithFrame:NSZeroRect];
  __weak MVWindow *weak = self;
  _agent.onMove = ^{
    [weak agentMoved];
  };
  _agent.onOpen = ^{
    [weak showPane:MVPaneActivity];
    [((MVWindow *)weak).inspector.activity showClient];
  };
  if (_apps) [_agent showApps:_apps];
  [_stage addSubview:_agent];
  MVToastClear(_agent);
  return _agent;
}

/// The device takes another size as the strip comes or goes: the new one fades in over the old, with no jump.
- (void)agentMoved {
  MVCrossfade(_stage.layer, kCATransition, kComesSeconds);
  [self layoutPicture];
}

- (double)agentRoom {
  return _agent.room;
}

- (void)layOutAgent {
  [self layOutTimeline];
  _agent.floor = self.timelineTop;
  [_agent sitUnder:_picture.width > 0 ? _frame.frame : NSZeroRect];
}

@end
