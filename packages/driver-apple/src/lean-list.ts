/**
 * What a lean simulator turns off: launchd's jobs, by label, grouped by what they serve, each group with why a device
 * under test does without it, and the jobs a list like it would take that stay on, with why. Keyed by the major version
 * of the iOS runtime the list was measured on: a runtime with none here is made full.
 */
export type LeanList = {
  off: { serves: string; why: string; jobs: string[] }[];
  kept: { job: string; why: string }[];
};

const apple = (...names: string[]) => names.map((n) => `com.apple.${n}`);

/**
 * Measured on iOS 27.2, on an iPhone 17 Pro: with these 82 off it boots, idles and passes the simulator suites, and each
 * job kept broke one of those when it was off too.
 */
const IOS_27: LeanList = {
  off: [
    {
      serves: 'Siri and speech',
      why: 'a test taps and types, and asks Siri nothing',
      jobs: apple(
        'assistantd',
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
        'gamed',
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
      serves: 'maps',
      why: "Maps' sync, corrections, destinations and analytics; the location a test sets is the simulator's own",
      jobs: apple('Maps.geocorrectiond', 'Maps.mapssyncd', 'maps.destinationd', 'geoanalyticsd'),
    },
    {
      serves: 'home and car',
      why: 'Home and CarPlay, with no home or car to reach',
      jobs: apple('CarPlayApp', 'carkitd', 'homed', 'homeeventsd'),
    },
    {
      serves: 'watch',
      why: 'a paired Apple Watch, which a simulator made alone has not',
      jobs: apple('nanoregistrylaunchd', 'nanotimekitcompaniond', 'nanobackupd'),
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
        'routined',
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
        'ScreenTimeAgent',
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
    {
      job: 'com.apple.navd',
      why: 'without it a home screen widget fails on its navigation service, again and again',
    },
    { job: 'com.apple.suggestd', why: "without it a push's banner never comes to be tapped" },
  ],
};

export const LEAN_LISTS: Readonly<Partial<Record<number, LeanList>>> = { 27: IOS_27 };
