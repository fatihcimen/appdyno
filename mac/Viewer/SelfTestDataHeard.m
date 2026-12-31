// What VoiceOver hears of the Data pane's parts: which it is on, of how many, and which are chosen.
#import "DataPane.h"
#import "SelfTest.h"
#import "Words.h"
#import <objc/message.h>

/// What an element VoiceOver meets answers when asked, where it answers at all: a proxy AppKit stands in for a cell answers
/// some questions only.
static id _Nullable asked(id element, SEL question) {
  return [element respondsToSelector:question] ? ((id (*)(id, SEL))objc_msgSend)(element, question) : nil;
}

/// The first radio group met from `element` on, its children walked as VoiceOver walks them.
static id _Nullable radioGroup(id element) {
  if ([asked(element, @selector(accessibilityRole)) isEqual:NSAccessibilityRadioGroupRole]) return element;
  for (id child in asked(element, @selector(accessibilityChildren))) {
    id group = radioGroup(child);
    if (group) return group;
  }
  return nil;
}

/// What VoiceOver hears of the parts in `pane`, from the pane on: the radio group's name, and each of its radio buttons as
/// its name and whether it is chosen, as "Files 1".
static NSString *heardParts(MVDataPane *pane) {
  id group = radioGroup(pane);
  NSMutableArray<NSString *> *heard = [NSMutableArray arrayWithObject:[NSString stringWithFormat:@"%@:", asked(group, @selector(accessibilityLabel)) ?: @"no radio group"]];
  for (id one in asked(group, @selector(accessibilityChildren))) {
    NSString *title = asked(one, @selector(accessibilityTitle)), *name = title.length ? title : asked(one, @selector(accessibilityLabel));
    id value = asked(one, @selector(accessibilityValue));
    [heard addObject:[NSString stringWithFormat:@"%@ %@ %@", asked(one, @selector(accessibilityRole)), name, value]];
  }
  return [heard componentsJoinedByString:@" "];
}

/// What VoiceOver is to hear of the parts with the one at `chosen` chosen.
static NSString *partsHeard(int chosen) {
  NSMutableArray<NSString *> *each = [NSMutableArray arrayWithObject:[MVWord(@"Data") stringByAppendingString:@":"]];
  NSArray<NSString *> *names = @[@"Files", @"Preferences", @"Databases"];
  for (int i = 0; i < 3; i++) [each addObject:[NSString stringWithFormat:@"%@ %@ %d", NSAccessibilityRadioButtonRole, MVWord(names[i]), i == chosen]];
  return [each componentsJoinedByString:@" "];
}

/// The parts, Files, Preferences and Databases, as VoiceOver meets them walking from the pane: one radio group, each a
/// radio button by its name that says whether it is chosen, and says so again as another is chosen.
void MVCheckDataHeard(MVDataPane *pane);

void MVCheckDataHeard(MVDataPane *pane) {
  [pane choosePart:MVDataFiles];
  NSString *files = heardParts(pane);
  [pane choosePart:MVDataPrefs];
  NSString *prefs = heardParts(pane);
  [pane choosePart:MVDataFiles];
  MVCheck(@"data: VoiceOver meets Files, Preferences and Databases as one radio group, each a radio button by its name that says whether it is chosen", [files isEqual:partsHeard(0)] && [prefs isEqual:partsHeard(1)], [NSString stringWithFormat:@"%@ | then %@", files, prefs]);
}
