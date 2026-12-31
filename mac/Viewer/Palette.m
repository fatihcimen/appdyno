// Every colour of the hub, by look, in one place. Whatever is read stands on one flat ground: the page's under a table, a
// pane or a page of the hub's, the group's under what belongs together on it, and the stage's behind a device. The
// dashboard's page wears the same colours, and `packages/core/test/palette.test.ts` holds the two together.
#import "Style.h"
#import "Window.h"

enum { kHues = 6 };
// Increase Contrast: lines stand this much stronger, and marks this much nearer the ink
static const double kStrongRule = 2.5, kStrongMark = 0.35, kStrongEdge = 0.5, kChosen = 0.1, kStrongChosenDark = 0.14;

typedef struct {
  uint32_t ink, quiet, accent, rule;
  /// The ground of a main button, white words on it; and the two ends of the one that begins something.
  uint32_t fill, fillFrom, fillTo;
  uint32_t good, watch, bad, agent;
  /// What needs a person as a mark: as bright as 3:1 lets it be, where a word's own amber reads as brown.
  uint32_t watchMark;
  uint32_t ground, surface, floats;
  /// What a table and its request are read on, flat, and what stands a little off it: a stripe, a box.
  uint32_t page, group;
  /// The light on the rim of what lies over a device.
  uint32_t edge;
  float edgeAlpha;
  /// A hue as a mark, and as the ground of a tile with a white symbol on it.
  uint32_t hues[kHues], tiles[kHues];
} MVSide;

static const MVSide kDark = {
    .ink = 0xF2F3F7,
    .quiet = 0xC6CAD6,
    .accent = 0x7EA2FF,
    .fill = 0x3862F2,
    .fillFrom = 0x3862F2,
    .fillTo = 0x7A3DF0,
    .rule = 0xFFFFFF,
    .good = 0x3EE08F,
    .watch = 0xFFBE3D,
    .watchMark = 0xFFBE3D,
    .bad = 0xFF6B5E,
    .agent = 0xC29BFF,
    .ground = 0x1C1D22,
    .surface = 0x2A2C33,
    .floats = 0x2F3139,
    .page = 0x1E1F24,
    .group = 0x25262B,
    .edge = 0xFFFFFF,
    .edgeAlpha = 0.13,
    .hues = {0x7EA2FF, 0xB79CFF, 0xFF8AD8, 0x5FD0F7, 0x9FB2FF, 0xE0A6FF},
    .tiles = {0x3358F0, 0x7B3DEB, 0xC92AA0, 0x0E86C9, 0x4A55D8, 0x9A35D0},
};

static const MVSide kLight = {
    .ink = 0x1A1C24,
    .quiet = 0x4B5062,
    .accent = 0x2447E0,
    .fill = 0x2447E0,
    .fillFrom = 0x2F52F0,
    .fillTo = 0x7A2EE0,
    .rule = 0x1A1C24,
    .good = 0x0B733C,
    .watch = 0x8A4C00,
    .watchMark = 0xC26A00,
    .bad = 0xC4201A,
    .agent = 0x6A32C8,
    .ground = 0xE8EAEF,
    .surface = 0xE4E6EC,
    .floats = 0xFFFFFF,
    .page = 0xFFFFFF,
    .group = 0xF4F5F8,
    .edge = 0xFFFFFF,
    .edgeAlpha = 0.8,
    .hues = {0x2447E0, 0x6A32C8, 0xA8189A, 0x0B6FA8, 0x3A4FC0, 0x7F2AC0},
    .tiles = {0x3358F0, 0x7B3DEB, 0xC92AA0, 0x0E86C9, 0x4A55D8, 0x9A35D0},
};

/// What stands out on the accent's own gradient, in either look.
static const uint32_t kHeroMark = 0xFF7FD0;

static NSColor *hex(uint32_t value, double alpha) {
  return [NSColor colorWithSRGBRed:(value >> 16 & 255) / 255.0 green:(value >> 8 & 255) / 255.0 blue:(value & 255) / 255.0 alpha:alpha];
}

BOOL MVIsDark(NSAppearance *look) {
  return [[look bestMatchFromAppearancesWithNames:@[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]] isEqual:NSAppearanceNameDarkAqua];
}

static const MVSide *sideOf(NSAppearance *look) {
  return MVIsDark(look) ? &kDark : &kLight;
}

#ifdef MV_SELFTEST
static int gWithoutColor = -1, gStrongContrast = -1, gReadsAloud = -1;

void MVTestReadsAloud(int on) {
  gReadsAloud = on;
}

void MVTestWithoutColor(int on) {
  gWithoutColor = on;
}

void MVTestStrongContrast(int on) {
  gStrongContrast = on;
}
#endif

BOOL MVStrongContrast(void) {
#ifdef MV_SELFTEST
  if (gStrongContrast >= 0) return gStrongContrast;
#endif
  return NSWorkspace.sharedWorkspace.accessibilityDisplayShouldIncreaseContrast;
}

BOOL MVWithoutColor(void) {
#ifdef MV_SELFTEST
  if (gWithoutColor >= 0) return gWithoutColor;
#endif
  return NSWorkspace.sharedWorkspace.accessibilityDisplayShouldDifferentiateWithoutColor;
}

BOOL MVReadsAloud(void) {
#ifdef MV_SELFTEST
  if (gReadsAloud >= 0) return gReadsAloud;
#endif
  return NSWorkspace.sharedWorkspace.voiceOverEnabled;
}

static NSColor *byLook(NSColor * (^of)(const MVSide *side)) {
  return [NSColor colorWithName:nil
                dynamicProvider:^NSColor *(NSAppearance *look) {
                  return of(sideOf(look));
                }];
}

/// A colour as it was made: once, and once more for a person who asks for more contrast, as what it is drawn as is kept
/// with it.
typedef struct {
  NSColor *__strong made[2];
  dispatch_once_t once[2];
} MVKept;

/// The colour kept, made by `of` where it was not yet. Two made anew at each call are never equal: every cell told the same
/// row again was drawn again, and each made, drew and gave back a colour of its own.
static NSColor *keptIn(MVKept *kept, NSColor * (^of)(const MVSide *side)) {
  int at = MVStrongContrast() ? 1 : 0;
  dispatch_once(&kept->once[at], ^{
    kept->made[at] = byLook(of);
  });
  return kept->made[at];
}

#define MVPLAIN(name, field)                              \
  NSColor *name(void) {                                   \
    static MVKept kept;                                   \
    return keptIn(&kept, ^NSColor *(const MVSide *side) { \
      return hex(side->field, 1);                         \
    });                                                   \
  }

MVPLAIN(MVInkColor, ink)
MVPLAIN(MVAccent, accent)
MVPLAIN(MVFill, fill)
MVPLAIN(MVFillFrom, fillFrom)
MVPLAIN(MVFillTo, fillTo)
MVPLAIN(MVSurface, surface)
MVPLAIN(MVFloatColor, floats)
MVPLAIN(MVGroundColor, ground)
MVPLAIN(MVPageColor, page)
MVPLAIN(MVGroupColor, group)

/// A mark or a state, under Increase Contrast nearer the ink, so that it reads at 4.5:1 on a card's solid ground.
static NSColor *mark(uint32_t value, const MVSide *side) {
  NSColor *plain = hex(value, 1);
  return MVStrongContrast() ? [plain blendedColorWithFraction:kStrongMark ofColor:hex(side->ink, 1)] : plain;
}

#define MVSTATE(name, field)                              \
  NSColor *name(void) {                                   \
    static MVKept kept;                                   \
    return keptIn(&kept, ^NSColor *(const MVSide *side) { \
      return mark(side->field, side);                     \
    });                                                   \
  }

MVSTATE(MVGreen, good)
MVSTATE(MVOrange, watch)
MVSTATE(MVRed, bad)
MVSTATE(MVMarkAmber, watchMark)
MVPLAIN(MVAgent, agent)

NSColor *MVQuietColor(void) {
  static MVKept kept;
  return keptIn(&kept, ^NSColor *(const MVSide *side) {
    return hex(MVStrongContrast() ? side->ink : side->quiet, 1);
  });
}

NSColor *MVCardEdge(void) {
  static MVKept kept;
  return keptIn(&kept, ^NSColor *(const MVSide *side) {
    return MVStrongContrast() ? hex(side->ink, kStrongEdge) : hex(side->edge, side->edgeAlpha);
  });
}

NSColor *MVRule(double alpha) {
  return byLook(^NSColor *(const MVSide *side) {
    return hex(side->rule, MIN(1, MVStrongContrast() ? alpha * kStrongRule : alpha));
  });
}

NSColor *MVChosenGround(void) {
  return byLook(^NSColor *(const MVSide *side) {
    return hex(side->rule, !MVStrongContrast() ? kChosen : side == &kDark ? kStrongChosenDark
                                                                          : kChosen * kStrongRule);
  });
}

static NSInteger hueAt(NSInteger at) {
  return ((at % kHues) + kHues) % kHues;
}

NSColor *MVHue(NSInteger at) {
  static MVKept kept[kHues];
  NSInteger hue = hueAt(at);
  return keptIn(&kept[hue], ^NSColor *(const MVSide *side) {
    return mark(side->hues[hue], side);
  });
}

NSColor *MVHueTile(NSInteger at) {
  static MVKept kept[kHues];
  NSInteger hue = hueAt(at);
  return keptIn(&kept[hue], ^NSColor *(const MVSide *side) {
    return hex(side->tiles[hue], 1);
  });
}

NSColor *MVHeroMark(void) {
  return hex(kHeroMark, 1);
}
