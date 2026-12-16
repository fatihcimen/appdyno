// The panes' text size chosen again, taken by each view that shows it where a person sees it, a view a pass. Taken by all
// in the pass that chose it, four Network windows of 5,000 requests held that pass 138 to 180 ms, one 50 to 62, and four
// closed ones as long, which no one saw; a pane in no window 4 to 5 ms more.
#import "Choices.h"
#import "Passes.h"
#import "Present.h"

/// The views that take the size; those of them that have yet to take the one chosen last; and those due to, in order.
static NSHashTable<NSView<MVTakesTextSize> *> *gTaking, *gKept;
static NSMutableArray<NSView<MVTakesTextSize> *> *gDue;
/// Whether a pass is asked for, for the next that is due.
static BOOL gAsked;

static void ask(void);

/// The first due that is seen takes the size, and the next comes a pass later. One no longer seen keeps it.
static void takeNext(void) {
  gAsked = NO;
  while (gDue.count) {
    NSView<MVTakesTextSize> *view = gDue.firstObject;
    [gDue removeObjectAtIndex:0];
    if (![gKept containsObject:view] || !MVSeen(view)) continue;
    [gKept removeObject:view];
    [view takeTextSize];
    break;
  }
  ask();
}

static void ask(void) {
  if (gAsked || !gDue.count) return;
  gAsked = YES;
  MVInPasses(@[^{
    takeNext();
  }]);
}

void MVTextSizeMaySee(NSView<MVTakesTextSize> *view) {
  if (![gKept containsObject:view] || [gDue containsObject:view]) return;
  [gDue addObject:view];
  ask();
}

void MVTakeTextSizesNow(NSView *view) {
  for (NSView<MVTakesTextSize> *kept in gKept.allObjects)
    if ([kept isDescendantOf:view] && kept.window.isVisible && !kept.isHiddenOrHasHiddenAncestor) {
      [gKept removeObject:kept];
      [kept takeTextSize];
    }
}

void MVTakeTextSizes(NSView<MVTakesTextSize> *view) {
  if (!gTaking) {
    gTaking = [NSHashTable weakObjectsHashTable];
    gKept = [NSHashTable weakObjectsHashTable];
    gDue = [NSMutableArray array];
    NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
    [center addObserverForName:MVPaneFontsChanged
                        object:nil
                         queue:nil
                    usingBlock:^(__unused NSNotification *note) {
                      for (NSView<MVTakesTextSize> *taking in gTaking.allObjects) {
                        [gKept addObject:taking];
                        MVTextSizeMaySee(taking);
                      }
                    }];
    // a window ordered in, brought back from the Dock or uncovered: what stands in it and kept a size takes it
    [center addObserverForName:NSWindowDidChangeOcclusionStateNotification
                        object:nil
                         queue:nil
                    usingBlock:^(NSNotification *note) {
                      for (NSView<MVTakesTextSize> *kept in gKept.allObjects)
                        if (kept.window == note.object) MVTextSizeMaySee(kept);
                    }];
  }
  [gTaking addObject:view];
}
