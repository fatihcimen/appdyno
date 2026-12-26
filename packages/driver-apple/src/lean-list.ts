import type { LEAN_IDS, LeanFeature } from '@appdyno/core';

/**
 * What a lean simulator turns off: launchd's jobs, by label, grouped by what they serve, each group a feature a person may
 * keep on, with why a device under test does without it, and the jobs a list like it would take that stay on, with why.
 * Keyed by the major version of the iOS runtime the list was measured on: a runtime with none here is made full.
 */
export type LeanList = {
  off: {
    id: (typeof LEAN_IDS.simulator)[number];
    serves: string;
    why: string;
    /** What a person finds not working while it is off. */
    stops: string;
    /** What was measured of it by itself, where anything was. */
    measured?: string;
    jobs: string[];
    /** Of its jobs, those an earlier appdyno's list left on: one made lean by that has the feature off all the same. */
    later?: string[];
    /** Of its jobs, those iOS itself loads only by a feature flag of its own: on and not loaded, they wait for no boot. */
    flagged?: string[];
  }[];
  /** `wasOff`: an earlier appdyno's list had it off, so a simulator made lean by one has it turned on again. */
  kept: { job: string; why: string; wasOff?: true }[];
};

const apple = (...names: string[]) => names.map((n) => `com.apple.${n}`);

/**
 * Measured on iOS 27.2, on an iPhone 17 Pro: with these 79 off it boots, idles and passes the simulator suites. Of the
 * jobs kept, the first three broke one of those when they were off too, and the seven after them were off until 1.6.2.
 */
const IOS_27: LeanList = {
  off: [
    {
      id: 'siri',
      serves: 'Siri and speech',
      why: 'a test taps and types, and asks Siri nothing',
      stops: 'Siri does not answer, and dictation and Shortcuts do not work',
      jobs: apple(
        'assistant_service',
        'assistant_cdmd',
        'siriactionsd',
        'siriinferenced',
        'siriknowledged',
        'sirittsd',
        'corespeechd',
        'speechmaintenanced',
        'voicebankingd',
      ),
    },
    {
      id: 'media',
      serves: 'news and media',
      why: "News, Weather, Tips, Books, Music, TV, Shazam and Game Center fetch and keep their own apps' content",
      stops: "News, Weather, Books, Music, TV, Shazam and Game Center's saved games do not work",
      jobs: apple(
        'newsd',
        'weatherd',
        'tipsd',
        'bookdatastored',
        'musicd',
        'itunescloudd',
        'medialibraryd',
        'mediaartworkd',
        'videosubscriptionsd',
        'tvremoted',
        'shazamd',
        'shazameventsd',
        'gamesaved',
      ),
    },
    {
      id: 'health',
      serves: 'health and fitness',
      why: "Health, Fitness and Activity keep and share a person's records",
      stops: 'HealthKit gives an app no data, and Health keeps loading',
      jobs: apple(
        'healthd',
        'healthappd',
        'healthcontentd',
        'healtheventsd',
        'healthrecordsd',
        'fitcore',
        'fitcore.session',
        'fitnesscoachingd',
        'fitnessintelligenced',
        'activityawardsd',
        'activitysharingd',
      ),
    },
    {
      id: 'widgets',
      serves: 'widgets and wallpaper',
      why: "the home screen's widgets, Live Activities and the gallery of wallpapers, some 30 processes that draw what no app under test shows; the wallpaper chosen is drawn as before",
      stops:
        "widgets stay empty, an app's own too, and Live Activities and the wallpaper gallery do not show",
      measured: 'about 1.9 GB less, measured together with one Maps service',
      jobs: apple('chronod', 'liveactivitiesd', 'PosterBoard'),
    },
    {
      id: 'maps',
      serves: 'maps',
      why: "Maps' sync, corrections, destinations, analytics and turn by turn, which only its widget asked for; the location a test sets is the simulator's own",
      stops: 'Maps gives no turn-by-turn directions and syncs nothing',
      jobs: apple(
        'Maps.geocorrectiond',
        'Maps.mapssyncd',
        'maps.destinationd',
        'geoanalyticsd',
        'navd',
      ),
      later: apple('navd'),
    },
    {
      id: 'home',
      serves: 'home and car',
      why: 'Home and CarPlay, with no home or car to reach',
      stops: 'HomeKit and CarPlay do not work',
      jobs: apple('CarPlayApp', 'carkitd', 'homed', 'homeeventsd'),
    },
    {
      id: 'intelligence',
      serves: 'intelligence',
      why: 'Apple Intelligence and the analysis of photos, media, places and people, which index and learn while the device idles',
      stops:
        'Apple Intelligence, Image Playground, translation and the analysis of photos do not work',
      jobs: apple(
        'intelligenceplatformd',
        'intelligencecontextd',
        'intelligenceflowd',
        'intelligencetasksd',
        'knowledgeconstructiond',
        'generativeexperiencesd',
        'GenerativeFunctions.agentstored',
        'imageplaygroundd',
        'photoanalysisd',
        'photosface',
        'mediaanalysisd',
        'mediaanalysisd.service',
        'spotlightknowledged',
        'spotlightknowledged.updater',
        'proactiveeventtrackerd',
        'peopled',
        'avatarsd',
        'stickersd',
        'translationd',
      ),
      flagged: apple('photosface', 'intelligenceflowd'),
    },
    {
      id: 'mail',
      serves: 'mail and calls',
      why: 'Mail, Exchange, FaceTime and the analysis of calls, with no account signed in',
      stops: 'Mail, Exchange accounts and FaceTime calls do not work',
      jobs: apple(
        'email.maild',
        'exchangesyncd',
        'icloudmailagent',
        'avconferenced',
        'facetimemessagestored',
        'callintelligenced',
      ),
    },
    {
      id: 'family',
      serves: 'family and screen time',
      why: "Find My, Emergency SOS, Safety Check, Screen Time and Family Sharing, a person's own device's",
      stops: 'Find My, Family Sharing, Emergency SOS and Screen Time limits do not work',
      jobs: apple(
        'findmy.findmylocated',
        'sosd',
        'safetycheckd',
        'ScreenTimeSettingsAgent',
        'UsageTrackingAgent',
        'FamilyControlsAgent',
        'familycircled',
      ),
    },
    {
      id: 'finance',
      serves: 'finance',
      why: "Wallet's orders and financial records",
      stops: "Wallet's orders and financial records do not work",
      jobs: apple('financed', 'finhealthd'),
    },
  ],
  kept: [
    { job: 'com.apple.nanoregistryd', why: 'without it the simulator does not finish booting' },
    {
      job: 'com.apple.sleepd',
      why: 'without it SpringBoard and mobiletimerd ask for its sleep server in a loop, and an idle simulator takes 13 times the CPU',
    },
    { job: 'com.apple.suggestd', why: "without it a push's banner never comes to be tapped" },
    {
      job: 'com.apple.ScreenTimeAgent',
      why: "without it Settings waits 22 s at its Screen Time page, by way of which each of its pages is opened, and a runner that starts meanwhile fails: SpringBoard has it as being updated until Settings' page has come",
      wasOff: true,
    },
    {
      job: 'com.apple.gamed',
      why: "without it each launch of an app by XCTest waited about 10 s on iOS 18.6, a person's own UI tests' too",
      wasOff: true,
    },
    {
      job: 'com.apple.assistantd',
      why: 'without it from its first boot on, Spotlight grew by 20 to 40 MB a second on iOS 26.4',
      wasOff: true,
    },
    ...['routined', 'nanoregistrylaunchd', 'nanotimekitcompaniond', 'nanobackupd'].map((name) => ({
      job: `com.apple.${name}`,
      why: 'without it a simulator of an earlier iOS was seen to hang, or not to finish booting, and it holds little',
      wasOff: true as const,
    })),
  ],
};

/** A group of the list as a person knows it: a feature by its name. */
export const featureOf = (group: LeanList['off'][number]): LeanFeature => ({
  id: group.id,
  name: `${group.serves.slice(0, 1).toUpperCase()}${group.serves.slice(1)}`,
  stops: group.stops,
  saves: group.measured ? 'memory' : 'unmeasured',
  ...(group.measured && { measured: group.measured }),
});

export const LEAN_LISTS: Readonly<Partial<Record<number, LeanList>>> = { 27: IOS_27 };

/** The features a simulator made here may have off, by the newest list. */
export const LEAN_FEATURES = (Object.values(LEAN_LISTS).at(-1)?.off ?? []).map(featureOf);
