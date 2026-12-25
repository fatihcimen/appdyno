/**
 * What a lean simulator turns off: launchd's jobs, by label, grouped by what they serve, each group with why a device
 * under test does without it, and the jobs a list like it would take that stay on, with why. Keyed by the major version
 * of the iOS runtime the list was measured on: a runtime with none here is made full.
 */
export type LeanList = {
  off: { serves: string; why: string; jobs: string[] }[];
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
      serves: 'Siri and speech',
      why: 'a test taps and types, and asks Siri nothing',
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
      serves: 'news and media',
      why: "News, Weather, Tips, Books, Music, TV, Shazam and Game Center fetch and keep their own apps' content",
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
      serves: 'health and fitness',
      why: "Health, Fitness and Activity keep and share a person's records",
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
      serves: 'widgets and wallpaper',
      why: "the home screen's widgets, Live Activities and the gallery of wallpapers, some 30 processes that draw what no app under test shows; the wallpaper chosen is drawn as before",
      jobs: apple('chronod', 'liveactivitiesd', 'PosterBoard'),
    },
    {
      serves: 'maps',
      why: "Maps' sync, corrections, destinations, analytics and turn by turn, which only its widget asked for; the location a test sets is the simulator's own",
      jobs: apple(
        'Maps.geocorrectiond',
        'Maps.mapssyncd',
        'maps.destinationd',
        'geoanalyticsd',
        'navd',
      ),
    },
    {
      serves: 'home and car',
      why: 'Home and CarPlay, with no home or car to reach',
      jobs: apple('CarPlayApp', 'carkitd', 'homed', 'homeeventsd'),
    },
    {
      serves: 'intelligence',
      why: 'Apple Intelligence and the analysis of photos, media, places and people, which index and learn while the device idles',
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
    },
    {
      serves: 'mail and calls',
      why: 'Mail, Exchange, FaceTime and the analysis of calls, with no account signed in',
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
      serves: 'family and screen time',
      why: "Find My, Emergency SOS, Safety Check, Screen Time and Family Sharing, a person's own device's",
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
      serves: 'finance',
      why: "Wallet's orders and financial records",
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

export const LEAN_LISTS: Readonly<Partial<Record<number, LeanList>>> = { 27: IOS_27 };
