/**
 * Each tool's arguments and what it answers, by its name. The build writes this out from the tools' own schemas:
 * what is published needs no other package's types, and zod's are not among them.
 */
export interface Tools {
  list_devices: { args: { selected?: boolean }; data: { devices: ({ serial: string; state: string; model?: string; kind: "phone" | "simulator" | "emulator"; allowed: boolean; selected: boolean; heldBy?: { pid: number; tool: string; since: string }; blocked?: { need: string; title: string; fix: string } })[] } | { serial: string; model: string; os: string; sdk?: number; screen: { w: number; h: number; density: number; rotation?: number }; agentVersion: string; foreground?: string; agentStarted?: boolean; app?: string } };
  use_device: { args: { device: string; app?: string; share?: boolean }; data: { serial: string; model: string; os: string; sdk?: number; screen: { w: number; h: number; density: number; rotation?: number }; agentVersion: string; foreground?: string; agentStarted?: boolean; app?: string } };
  manage_simulator: { args: { action: "list" | "boot" | "create" | "shutdown"; name?: string }; data: { done: string; devices?: ({ id: string; name: string; state: "running" | "stopped"; serial?: string; startedHere: boolean })[]; serial?: string } };
  set_device: { args: { name: "orientation" | "location" | "clipboard" | "dark_mode" | "text_size" | "reduce_motion" | "increase_contrast" | "reduce_transparency" | "animations" | "locale" | "network" | "proxy" | "battery" | "airplane" | "wifi" | "mobile_data" | "fold" | "thermal" | "restore" | "biometric" | "call" | "sms" | "keychain" | "memory_warning" | "shake"; value?: string; title?: string; app?: string; read?: "diff" | "full" | "none" }; data: { done: string; value?: string; changed?: Record<string, string>; notRestored?: (string)[]; reads?: Record<string, string> } | { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } | { done: string } | { done: string } };
  read_screen: { args: { selector?: { text?: string; id?: string; role?: string; index?: number }; raw?: boolean; views?: boolean }; data: { elements: number; foreground?: string; warnings: (string)[]; nodes?: ({ ref?: string; type: string; label?: string; text?: string; identifier?: string; placeholder?: string; rect?: { x: number; y: number; width: number; height: number }; parent?: number; flags: (string)[] })[]; framework?: string; views?: ({ class: string; rect: { x: number; y: number; width: number; height: number }; id?: string; label?: string; text?: string; hidden?: boolean; alpha?: number; flags?: (string)[]; controller?: string; parent?: number })[] } | { matches: ({ ref: string; role: string; label: string; id?: string; x: number; y: number; enabled: boolean; checked: boolean; focused: boolean; value?: string; bounds: { x: number; y: number; w: number; h: number } })[] } };
  take_screenshot: { args: { points?: boolean; width?: number; watchMs?: number; strip?: boolean; file?: string; overwrite?: boolean; inline?: boolean }; data: { width: number; height: number; scale?: number; warnings: (string)[]; file?: string; motion?: { frames: number; noisy: boolean; regions: number } } };
  check_element: { args: { ref?: string; selector?: { text?: string; id?: string; role?: string; index?: number }; check?: "exists" | "absent" | "text" | "enabled" | "checked" | "focused" | "moves"; equals?: string; expect?: boolean; timeoutMs?: number; read?: "diff" | "full" | "none" }; data: { met: boolean; gone: boolean; found?: { ref: string; label: string }; screen: "none" | "unchanged" | "diff" | "full" } | { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } };
  check_screen: { args: { check: "accessibility" | "visual" | "visual_baseline"; name?: string; dir?: string; tolerance?: number; masks?: ({ x?: number; y?: number; w?: number; h?: number; text?: string; id?: string; role?: string })[]; types?: ("contrast" | "elementDetection" | "hitRegion" | "sufficientElementDescription" | "dynamicType" | "textClipped" | "trait" | "imageContrast" | "duplicateLabel")[]; maxIssues?: number }; data: { engine: string; truncated: boolean; issues: ({ type: string; rule: string; message: string; label?: string; x?: number; y?: number })[] } | { done: string; file: string; same?: boolean; percent?: number; differing?: number } };
  tap_screen: { args: { ref?: string; x?: number; y?: number; selector?: { text?: string; id?: string; role?: string; index?: number }; count?: number; holdMs?: number; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } };
  swipe_screen: { args: { direction?: "up" | "down" | "left" | "right"; ref?: string; x?: number; y?: number; selector?: { text?: string; id?: string; role?: string; index?: number }; until?: { text?: string; id?: string; role?: string; index?: number }; maxSwipes?: number; distance?: number; exact?: boolean; to?: { ref?: string; x?: number; y?: number; selector?: { text?: string; id?: string; role?: string; index?: number } }; durationMs?: number; holdMs?: number; scale?: number; pointers?: (({ x: number; y: number; t: number })[])[]; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } };
  type_text: { args: { text: string; ref?: string; x?: number; y?: number; selector?: { text?: string; id?: string; role?: string; index?: number }; replace?: boolean; submit?: boolean; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } };
  press_key: { args: { key: string; count?: number; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } };
  run_steps: { args: { steps: ({ tool: string })[]; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } };
  answer_alert: { args: { answer?: string; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } };
  ask_person: { args: { reason: string; timeoutS?: number }; data: { done: string; by: "person" | "screen" | "timeout"; waitedMs: number } };
  show_mirror: { args: { action: "open" | "close" | "status" | "stats"; quality?: "auto" | "high" | "standard"; wifi?: boolean }; data: { done: string; mirrors: (Record<string, unknown>)[] } };
  launch_app: { args: { app?: string; restart?: boolean; args?: (string)[]; env?: Record<string, string>; language?: string; probe?: boolean; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string } };
  manage_app: { args: { action: "list" | "state" | "install" | "uninstall" | "clear" | "grant" | "revoke" | "build_and_run" | "stop"; app?: string; path?: string; files?: (string)[]; service?: string; scheme?: string; configuration?: string; args?: (string)[]; env?: Record<string, string>; all?: boolean; read?: "diff" | "full" | "none"; background?: boolean }; data: { done: string; screen?: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings?: (string)[]; code?: string; hint?: string; apps?: ({ id: string; name?: string; version?: string })[]; state?: "not_installed" | "stopped" | "running" | "foreground"; app?: string } | { done: string } };
  transfer_files: { args: { action: "pull" | "push" | "media"; path: string; app?: string }; data: { done: string; screen?: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings?: (string)[]; code?: string; hint?: string; apps?: ({ id: string; name?: string; version?: string })[]; state?: "not_installed" | "stopped" | "running" | "foreground"; app?: string } | { done: string; value?: string; changed?: Record<string, string>; notRestored?: (string)[]; reads?: Record<string, string> } };
  open_link: { args: { url?: string; settings?: string; links?: string; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string; links?: ({ url: string; kind: "scheme" | "domain" | "filter"; state?: string })[] } };
  send_push: { args: { app?: string; type?: string; title?: string; body?: string; image?: string; data?: Record<string, string>; payload?: string; read?: "diff" | "full" | "none" }; data: { done: string; screen: "none" | "unchanged" | "diff" | "full"; changes?: { added: number; removed: number; changed: number }; elements?: number; foreground?: string; settled?: boolean; settleMs?: number; changed?: boolean; busy?: (string)[]; open?: boolean; alert?: { texts: (string)[]; buttons: ({ label: string; x: number; y: number })[] }; answered?: string; closed?: boolean; found?: boolean; wasRunning?: boolean; moving?: boolean; warnings: (string)[]; code?: string; hint?: string; types?: ({ type: string; route: string; fields: (string)[]; template: string; tokens?: (string)[] } | { type: string; why: string })[] } };
  read_logs: { args: { source?: "app" | "crashes"; app?: string; since?: string; level?: "verbose" | "debug" | "info" | "warn" | "error"; contains?: string; limit?: number; symbols?: string }; data: { lines: number; dropped: number; source: string; note?: string } | { reports: ({ at: string; reason: string; detail?: string; file?: string; symbolicated?: string })[]; source: string; note?: string; exits?: ({ reason: string; count: number; newest: string; memory?: string })[] } };
  capture_network: { args: { action: "paths" | "start" | "read" | "stop" | "mock" | "throttle" | "check"; via?: "proxy" | "probe" | "packets" | "bytes"; proxy?: string; app?: string; bodies?: boolean; har?: string; id?: number; path?: string; shape?: boolean; diff?: number; after?: number; contains?: string; method?: string; status?: string; limit?: number; save?: string; overwrite?: boolean; rules?: (string)[]; add?: boolean; has?: string; timeoutMs?: number; from?: string; unmatched?: "pass" | "fail"; strict?: boolean; throttle?: string }; data: { done?: string; paths?: ({ via: string; sees?: string; refused?: string })[]; entries?: ({ at?: string; method?: string; url?: string; status?: number; ms?: number; direction?: string; host?: string; packets?: number; bytes?: number; body?: boolean; error?: string; code?: number; id?: number; how?: string; rule?: string; to?: string; inFlight?: boolean; timings?: Record<string, unknown> })[]; inFlight?: ({ at?: string; method?: string; url?: string; status?: number; ms?: number; direction?: string; host?: string; packets?: number; bytes?: number; body?: boolean; error?: string; code?: number; id?: number; how?: string; rule?: string; to?: string; inFlight?: boolean; timings?: Record<string, unknown> })[]; dropped?: number; source?: string; bodies?: string; note?: string; unseen?: Record<string, number>; saved?: string; detail?: (string)[]; rules?: ({ rule: string; hits: number; off?: boolean })[]; throttle?: string; added?: (string)[] } };
  inspect_app: { args: { action: "web_pages" | "web_elements" | "web_click" | "web_eval" | "rn_targets" | "rn_logs" | "rn_reload" | "ax_list" | "ax_press"; app?: string; page?: string; selector?: string; js?: string; metro?: string; target?: string; ms?: number; name?: string }; data: { done?: string; page?: string; pages?: ({ id: string; title: string; url: string; app?: string; visible?: boolean })[]; elements?: ({ tag: string; text: string; role?: string; selector?: string; x: number; y: number })[] } | { done: string; targets?: ({ id: string; title?: string })[]; lines?: number; dropped?: number } | { done: string; elements?: ({ caption: string; identifier?: string })[] } };
  record_session: { args: { kind: "video" | "report" | "timeline" | "flight"; action: "start" | "stop" | "write"; file?: string; overwrite?: boolean; maxSeconds?: number; dir?: string }; data: { done: string; files: (string)[]; since?: string; durationMs?: number; frames?: number; note?: string } | { done: string; dir: string; file?: string; steps?: number; timeline?: string; timelineBytes?: number; saved?: (string)[] } };
  measure_performance: { args: { metric: "snapshot" | "launch" | "scroll" | "frames" | "cpu" | "heap"; app?: string; cpuWindowMs?: number; also?: ("threads" | "network" | "energy" | "anonMemory" | "startInfo" | "surface" | "battery" | "exits" | "size")[]; batteryWindowMs?: number; scenario?: string; mode?: "cold" | "warm" | "hot"; repeats?: number; compile?: "speed" | "speed-profile" | "verify"; trace?: boolean; baselineProfile?: boolean; probe?: boolean; baseline?: boolean; direction?: "up" | "down"; swipes?: number; x?: number; y?: number; selector?: { text?: string; id?: string; role?: string; index?: number }; seconds?: number; what?: "frames" | "hangs" | "xct_hitches" | "xct_launch"; dsym?: string; profile?: "java_hprof" | "heapprofd" }; data: { id: string; raw: string; virtualDevice: boolean; noise: (string)[]; surface?: { layer: string; refreshMs: number; frames: number; fps: number; p50Ms: number; p95Ms: number; worstMs: number; slow34Percent: number; slow50Percent: number; drawing: boolean }; startReason?: string; startType?: string; startPhases?: Record<string, number>; startReasons?: (string)[]; anonSwapKb?: number; rssAnonKb?: number; swapKb?: number; processState?: string; bitmapKb?: number; wakeLocks?: ({ tag: string; ms: number; longestMs: number; count: number; exempt?: string })[]; wakeLockMs?: number; longestLockMs?: number; wakeups?: number; wakeupsPerHour?: number; alarms?: number; jobs?: number; cpuPercent: number; cpuBehind?: string; memoryKb: number; memoryKind: "pss" | "footprint"; peakKb?: number; javaHeapKb?: number; nativeHeapKb?: number; frames?: { slowPercent?: number; frozenPercent?: number; total: number; jankyPercent: number; frozen: number; p95Ms?: number }; deviceLoad?: (number)[]; threads?: ({ tid: number; name: string; percent: number; over90Ms: number })[]; rxBytes?: number; txBytes?: number; energyMah?: number; energyMj?: number; energyImpact?: number; energyModelled?: boolean; crashes?: number; anrs?: number; userAnrs?: number; exitsHeld?: { crashes: number; anrs?: number; userAnrs?: number; total: number; atLeast?: boolean }; sizeBytes?: number; lacking?: (string)[] } | { id: string; raw: string; virtualDevice: boolean; noise: (string)[]; mode: "cold" | "warm" | "hot"; samples: ({ totalMs?: number; state?: string })[]; medianMs?: number; excessive?: boolean; fullyDrawnMedianMs?: number; compile?: string; tracePath?: string; reasons?: (string)[]; findings?: (string)[]; baselineProfile?: { present: boolean; state?: string; applied: boolean; rules?: number; withoutMs: (number)[]; withMs: (number)[]; verdict?: "worth-it" | "no-gain" | "slower" }; baselineFile?: string; next?: string } | { id: string; raw: string; virtualDevice: boolean; noise: (string)[]; rounds: ({ rewound?: boolean; frames: number; badRows?: number; jankyPercent: number; frozen: number; p95Ms?: number; surface?: { frames: number; fps: number; p95Ms: number; slow34Percent: number; slow50Percent: number; refreshMs: number }; memStartKb: number; memEndKb: number; activities?: number; appContexts?: number; viewRootImpl?: number })[]; jankMedianPercent?: number; frozen: number; slowPercent?: number; frozenPercent?: number; memGrowth?: number; findings: (string)[] } | { id: string; raw: string; virtualDevice: boolean; noise: (string)[]; frames?: number; appDeadlineMissed?: number; appJankPercent?: number; jankyPercent?: number; slowFrames?: number; slowBecause?: string; p50Ms?: number; p95Ms?: number; worstMs?: number; heldMs?: number; frozen?: number; hitches?: number; hitchMs?: number; hitchRatio?: number; tracePath?: string; missed?: number; stalls?: number; limits?: string; hangs?: number; hangCauses?: ({ ms: number; kind: "busy" | "blocked"; cpuPercent: number; function?: string })[]; metrics?: Record<string, (number)[]> } | { id: string; raw: string; virtualDevice: boolean; samples: number; top: ({ percent: number; symbol: string })[]; appTop?: ({ percent: number; symbol: string })[] } | { id: string; file: string; bytes: number; leaks?: number; top?: ({ name: string; bytes: number; count: number })[] } };
  compare_performance: { args: { action?: "compare" | "why" | "reference" | "budget" | "baseline" | "dashboard" | "functions" | "prune" | "query"; limitGb?: number; dryRun?: boolean; from?: string; to?: string; app?: string; scenario?: string; deviceClass?: string; last?: number; replace?: boolean; kind?: string; max?: number; min?: number; format?: "text" | "json" | "junit"; dsym?: string; trace?: string; sql?: string; table?: string; limit?: number }; data: { prune?: { limitBytes: number; beforeBytes: number; afterBytes: number; removed: number; over: boolean; stopped?: string }; functions?: ({ symbol: string; beforeMs: number; afterMs: number; changeMs: number })[]; failed: boolean; exitCode: number; reports: (Record<string, unknown>)[]; answers?: (Record<string, unknown>)[]; baselines?: (string)[]; references?: (string)[]; file?: string } | { columns: (string)[]; rows: ((string)[])[]; dropped: number; trace: string } };
  run_flow: { args: { action: "record" | "stop" | "save" | "run" | "test" | "export"; file?: string; to?: string; from?: number; params?: (string)[]; envFile?: string; overwrite?: boolean; iterations?: number; retries?: number; tags?: (string)[]; scenario?: string }; data: { done: string; file?: string; steps?: number; verdict?: "PASS" | "FAIL"; record?: string; page?: string; failed?: (string)[]; flagged?: (string)[]; timings?: ({ n: number; line: number; file?: string; step: string; ms: number; settledMs?: number; actMs?: number; settled?: boolean; changed?: boolean; warnings?: (string)[] })[]; journey?: { id: string; raw: string; scenario: string; iterations: number; totalMs?: number; samples: (number)[]; steps: ({ step: string; ms?: number; unsettled?: number; framesP95Ms?: number; framesWorstMs?: number; memoryKb?: number })[]; note?: string; noise: (string)[] } } };
}
export type ToolName = keyof Tools & string;
export type ConnectOptions = {
    /** The device's serial; with none, the only one connected. */
    device?: string;
    /** The app the tools act on, where a call names none. */
    app?: string;
    /** Devices it may drive; with none, any. */
    allowDevices?: RegExp;
    /**
     * Links `open_link` opens with nothing asked, as `--allow-urls` gives a server, and the only ones it opens then. With
     * none, a web link and a scheme the selected app says it opens: any other is refused `PERMISSION_REQUIRED`, as a
     * program has no person to ask.
     */
    allowUrls?: RegExp;
    /** Drives a device another process holds, beside it, and holds it against none. `APPDYNO_SHARE=1` says so too. */
    share?: boolean;
    /**
     * Folders a tool may write in where a call names the path, beside the folder the program runs in and appdyno's own
     * state folder: a path anywhere else is refused, `POLICY_DENIED`. `APPDYNO_ALLOW_WRITE` lists more, as `PATH` does.
     */
    allowWrite?: string[];
    /**
     * `manage_app` `build_and_run` runs a project's own build scripts on this Mac, as `--allow-build` lets a server: without it
     * the call is refused `PERMISSION_REQUIRED`, as a program has no person to ask. Only a project inside the folders
     * above is built.
     */
    allowBuild?: boolean;
    /**
     * Texts never shown back in an answer, typed or put on the clipboard, as a test account's password. `APPDYNO_SECRETS`
     * (`a,b`) and the lines of the file `APPDYNO_SECRETS_FILE` names join them. Hidden in text alone: a screenshot and a
     * video show the screen as it was.
     */
    secrets?: string[];
    /** The same limits as one object, which `openDevice` takes too: see `Policy`. */
    policy?: Policy;
    /** An iPhone's signing for this device alone: see `Signing`. */
    signing?: Signing;
};
/**
 * What a program lets appdyno show and do, in one object that `connect` and `openDevice` both take. On `connect` each
 * field adds to the option of the same meaning: `secrets` to `secrets`, `write` to `allowWrite`, and `urls` stands in
 * place of `allowUrls`.
 */
export type Policy = {
    /** Texts never shown back, as a test account's password. Hidden in text alone, not in a picture. */
    secrets?: string[];
    /** The only apps that may be launched, stopped or cleared, and that a link may open in; with none, any. */
    apps?: string[];
    /** The only links that may be opened. */
    urls?: RegExp;
    /** Folders a file may be written in, beside the folder the program runs in and appdyno's own state folder. */
    write?: string[];
};
/**
 * What signs the runner for an iPhone: a development provisioning profile's path, and the keychain that holds its
 * identity, with its password where that keychain is locked. Given here it stands in place of `APPDYNO_IOS_PROFILE`,
 * `APPDYNO_IOS_KEYCHAIN` and `APPDYNO_IOS_KEYCHAIN_PASSWORD`, for this device alone. appdyno neither prints nor keeps
 * the password: read it from where secrets are kept, not from the source.
 */
export type Signing = {
    profile: string;
    keychain?: string;
    keychainPassword?: string;
};
/** What a tool answered: the words a person would read, its images, and its data. */
export type Answer<N extends ToolName> = {
    text: string;
    images: {
        data: string;
        mimeType: string;
    }[];
    data: Tools[N]['data'];
    /** With `raw`, every element of the screen the call left: see `ScreenNode`. */
    nodes?: ScreenNode[];
};
/** One element of the screen's tree, as `read_screen` with `raw: true` gives it in `data.nodes`. */
export type ScreenNode = {
    /** What `tap_screen` takes: none on an element no touch reaches. */
    ref?: string;
    type: string;
    label?: string;
    text?: string;
    identifier?: string;
    placeholder?: string;
    rect?: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    /** Its parent's index in the list; none for a root. */
    parent?: number;
    flags: string[];
};
/** Every code a refusal has. One may be added in a minor release: a program that takes each apart has a default. */
export type ErrorCode = 'TIMEOUT' | 'CANCELLED' | 'DEVICE_GONE' | 'AGENT_UNAVAILABLE' | 'AGENT_CONFLICT' | 'AGENT_VERSION_MISMATCH' | 'UNSUPPORTED' | 'PERMISSION_REQUIRED' | 'NOT_FOUND' | 'NO_FOCUS' | 'APP_NOT_RUNNING' | 'POLICY_DENIED' | 'INVALID_ARGUMENT' | 'STALE' | 'SCREEN_OFF' | 'INTERNAL' | 'AMBIGUOUS' | 'CHECK_FAILED' | 'BUILD_FAILED' | 'DEVICE_CLAIMED' | 'DEVICE_LOCKED' | 'OFFLINE';
/** What a refused call throws. `dispatched`: whether its touch went out, where it had one. */
export type Refusal = Error & {
    code: ErrorCode;
    hint?: string;
    dispatched?: boolean | 'unknown';
};
/** One step of a replay, before its action and after the screen settled. */
export type StepEvent = {
    phase: 'before';
    n: number;
    total: number;
    step: {
        action: string;
        line: number;
    };
} | {
    phase: 'after';
    n: number;
    total: number;
    step: {
        action: string;
        line: number;
    };
    /** `step`: its line of the file, never a value. `ms`: all of the step. */
    result: {
        step: string;
        ms: number;
        settledMs?: number;
    };
};
/** An `AbortSignal`, by what a call needs of it: these types stand without a library that declares one. */
export type StopSignal = {
    readonly aborted: boolean;
    addEventListener(type: 'abort', listener: () => void): void;
};
export type ReplayOptions = {
    /** The step to begin at, from 1. */
    from?: number;
    params?: Record<string, string>;
    /** Around each step's action, awaited. A throw ends the run with its error. */
    onStep?: (e: StepEvent) => void | Promise<void>;
    /** Where a failure leaves its screenshot and tree. */
    evidence?: string;
    /** Stops the run as it stops a call: `dispatched` is `true` once a step's action was done. */
    signal?: StopSignal;
};
/** What a call takes beside its arguments. */
export type CallOptions = {
    /**
     * Stops the call when it aborts: the call rejects with a `Refusal` whose `code` is `CANCELLED`. Its `dispatched` is
     * `false` where nothing of it had left for the device, and `'unknown'` once an action had: the screen says which.
     */
    signal?: StopSignal;
    /**
     * The answer also carries `nodes`, the tree of the screen the call left: the one an action's answer was read from,
     * with no second read, its words cleaned as the answer's are.
     */
    raw?: boolean;
};
/** A step of a replay that ran to its end. `skipped`: why it did not run, where it is another platform's. */
export type ReplayStep = {
    n: number;
    step: string;
    ms: number;
    settledMs?: number;
    skipped?: string;
};
/** A step that failed. `phase`: of the setup or of the teardown; none: of the flow's own steps. */
export type ReplayFailure = {
    n: number;
    step: string;
    message: string;
    code?: string;
    hint?: string;
    phase?: 'setup' | 'teardown';
};
export type ReplayResult = {
    /** The setup and the flow's own steps passed, and the teardown cleaned up: a run a next one can start after. */
    passed: boolean;
    /**
     * The teardown failed, so the next run starts from what it left. Where the flow's own steps passed, this is all
     * that keeps `passed` false, and `failure` is absent: `teardown.failed` says why.
     */
    teardownFailed?: true;
    /** The flow's own steps that ran to their end. */
    steps: ReplayStep[];
    /** The setup's, where the flow has one. */
    setup?: ReplayStep[];
    /** The first failure of the setup or of the flow's own steps, which ended them. */
    failure?: ReplayFailure;
    /** What the teardown did, where the flow has one: every step of it ran, and each that failed is here. */
    teardown?: {
        ok: boolean;
        steps: ReplayStep[];
        failed: ReplayFailure[];
    };
    /**
     * What the replay could not clean up after its steps, a line each, as the mock rules they added: `passed` is then
     * false, as the next run starts from what it left.
     */
    cleanup?: string[];
};
export type Appdyno = {
    /** A tool of the MCP server, by its name. A refusal throws: see `Refusal`. */
    tool<N extends ToolName>(name: N, args: Tools[N]['args'], options?: CallOptions): Promise<Answer<N>>;
    /** Runs a flow file on this device. */
    replay(file: string, options?: ReplayOptions): Promise<ReplayResult>;
    /**
     * Puts back what it changed on the device, and lets it go. `cleanup`: what it could not put back, a line each, also
     * written to stderr; it does not reject for them.
     */
    close(): Promise<{
        cleanup: string[];
    }>;
};
/** A device to drive from code: nothing is opened until the first call. */
export declare function connect(options?: ConnectOptions): Appdyno;
