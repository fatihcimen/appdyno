import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

/** The name this server goes by in a client's list. */
export const SERVER = 'appdyno';

/** `env`: what the command needs that the client does not give, as a PATH where Node is for one opened from the Dock. */
export type Stdio = { command: string; args: string[]; env?: Record<string, string> };

/** What most clients take, from the npm package. The app gives its own command. */
export const STDIO: Stdio = { command: 'npx', args: ['-y', 'appdyno', 'mcp'] };

/** Words in both of the hub's languages. */
export type Translated = { en: string; tr: string };

/** What a prompt asks of a client that treats it its own way: a measure's minutes, acting on a device, or a picture. */
export type PromptKind = 'long' | 'acts' | 'picture';

/** What any client has, wherever it runs. */
export type Named = {
  name: string;
  /** What it calls itself in MCP's `clientInfo`, which only its own call shows: `docs/guides/clients.md` says which were seen. */
  says: RegExp;
  /** Where a person sees that it worked. */
  check: Translated;
  /** Where a prompt goes differently in it. */
  notes?: Partial<Record<PromptKind, Translated>>;
  /** What to call it on a device, where its name is for more than one app. */
  short?: string;
  /** Its name in Turkish, where that is more than a name. */
  tr?: string;
  /** What its app may go by in Applications, the first that is there, where that is not what it is called on a device. */
  app?: string[];
};

/**
 * What tells a client to run this server's tools with nothing asked, as its own documentation has it: a setting of the
 * server's entry, a rule in a list of a settings file, which it reads in any of these forms, or a key for each tool in
 * the file that has the entry, for a client that knows no word for them all.
 */
export type Allows = {
  /** What of the client goes by it, where that is not the whole. */
  part?: string;
} & (
  | { entry: Record<string, string | boolean> }
  | {
      file: string;
      moved?: { env: string; file: string };
      list: string[];
      rules: string[];
      /** What has to stand before it is written: a file that says its program is here, or a list whose first rule would put away the one in the client's window. */
      only?: 'file' | 'list';
    }
  | { tools: string[]; each: string; key: string; value: string }
);

export type Client = Named & {
  /** Under the home folder, in order: the first that exists, else the first whose folder does. */
  files: string[];
  /** The variable that moves the file, and where it is under that. */
  moved?: { env: string; file: string };
  /** `json` refuses comments, as those clients do. */
  format: 'json' | 'jsonc' | 'toml';
  /** What the file lists its servers under. */
  key: string;
  entry: (server: Stdio) => Record<string, unknown>;
  /** Its file in a repository, for everyone who works there, from the root: the same keys as in its own. */
  project?: string[];
  /** The client writes this file itself: added to when it exists, and never begun for it. */
  ownFile?: true;
  /** Where its documentation names a setting for it. */
  allows?: Allows;
  /** What a person does in the client itself, where no file is known to have the setting, or not for all of it. */
  byHand?: Translated;
  /** Opened from the Dock, so it has none of a shell's `PATH`, and its entry is tried with none. */
  dock?: true;
  /** What its app may be called in an Applications folder, for the icon a person knows it by; none for one of a terminal. */
  apps?: string[];
};

/** Each as its own documentation has it. */
export const CLIENTS: Client[] = [
  {
    name: 'Claude Code',
    says: /claude-code/i,
    app: ['Claude'],
    check: {
      en: '`claude mcp list` should say Connected. In a folder you have not trusted it says Not checked: start `claude` there once and trust it. Inside a session, `/mcp`.',
      tr: '`claude mcp list` çıktısında Connected görünmeli. Güvenmediğiniz bir klasörde Not checked der: orada bir kez `claude` başlatıp klasöre güvenin. Oturum içinde `/mcp` yazın.',
    },
    files: ['.claude.json'],
    moved: { env: 'CLAUDE_CONFIG_DIR', file: '.claude.json' },
    format: 'json',
    key: 'mcpServers',
    entry: (server) => server,
    ownFile: true,
    project: ['.mcp.json'],
    allows: {
      file: '.claude/settings.json',
      moved: { env: 'CLAUDE_CONFIG_DIR', file: 'settings.json' },
      list: ['permissions', 'allow'],
      rules: [`mcp__${SERVER}`, `mcp__${SERVER}__*`],
    },
  },
  {
    name: 'Claude Desktop',
    apps: ['Claude.app'],
    says: /claude-ai/i,
    app: ['Claude'],
    check: {
      en: 'Quit it with Cmd-Q and open it again, then the + under the chat box, Connectors.',
      tr: 'Cmd-Q ile kapatıp yeniden açın, sonra sohbet kutusunun altındaki +, Connectors.',
    },
    notes: {
      long: {
        en: 'A call has about 3 to 4 minutes here: run `appdyno ios build` before a first iOS use.',
        tr: "Burada bir çağrının süresi 3-4 dakika kadardır: iOS'ta ilk kullanımdan önce `appdyno ios build` çalıştırın.",
      },
    },
    files: ['Library/Application Support/Claude/claude_desktop_config.json'],
    format: 'json',
    key: 'mcpServers',
    entry: (server) => server,
    byHand: {
      en: 'choose Always allow when it asks, or for all of them under Customize, Connectors, appdyno, Tool permissions.',
      tr: 'sorduğunda Always allow seçin, ya da hepsi için: Customize, Connectors, appdyno, Tool permissions.',
    },
    dock: true,
  },
  {
    name: 'Cursor',
    apps: ['Cursor.app'],
    says: /cursor/i,
    check: {
      en: "In Cursor's Output panel (Cmd-Shift-U), choose MCP Logs.",
      tr: "Cursor'ın Output panelinde (Cmd-Shift-U) MCP Logs'u seçin.",
    },
    files: ['.cursor/mcp.json'],
    project: ['.cursor/mcp.json'],
    format: 'jsonc',
    key: 'mcpServers',
    entry: (server) => server,
    allows: {
      file: '.cursor/permissions.json',
      list: ['mcpAllowlist'],
      rules: [`${SERVER}:*`],
      only: 'list',
    },
    byHand: {
      en: `put "mcpAllowlist": ["${SERVER}:*"] in ~/.cursor/permissions.json. That list takes the place of the one in its window: put in it what that one holds.`,
      tr: `~/.cursor/permissions.json dosyasına "mcpAllowlist": ["${SERVER}:*"] yazın. Bu liste penceresindekinin yerine geçer: oradakileri de buna yazın.`,
    },
  },
  {
    name: 'VS Code',
    apps: ['Visual Studio Code.app'],
    says: /visual studio code/i,
    app: ['Visual Studio Code'],
    check: {
      en: 'Accept the prompt that asks whether you trust the server, then Chat: Open Customizations, MCP Servers.',
      tr: 'Sunucuya güvenip güvenmediğinizi soran istemi onaylayın, sonra Chat: Open Customizations, MCP Servers.',
    },
    // a Mac's, then Linux's
    files: ['Library/Application Support/Code/User/mcp.json', '.config/Code/User/mcp.json'],
    project: ['.mcp.json'],
    format: 'jsonc',
    key: 'servers',
    entry: (server) => ({ type: 'stdio', ...server }),
    byHand: {
      en: 'run Chat: Manage Tool Approval from its Command Palette, and allow appdyno there without approval.',
      tr: "Command Palette'ten Chat: Manage Tool Approval komutunu çalıştırın ve appdyno'ya orada without approval ile izin verin.",
    },
  },
  {
    // its command line, and the chat of VS Code that runs on it
    name: 'GitHub Copilot',
    says: /copilot/i,
    check: {
      en: "`copilot mcp list` shows appdyno. In VS Code's chat, choose Copilot and run Chat: Open Customizations, MCP Servers.",
      tr: "`copilot mcp list` çıktısında appdyno görünür. VS Code'un sohbetinde Copilot'u seçip Chat: Open Customizations, MCP Servers komutunu çalıştırın.",
    },
    files: ['.copilot/mcp-config.json'],
    moved: { env: 'COPILOT_HOME', file: 'mcp-config.json' },
    format: 'jsonc',
    key: 'mcpServers',
    entry: (server) => ({ type: 'stdio', ...server, tools: ['*'] }),
    project: ['.mcp.json'],
    byHand: {
      en: `start it with \`copilot --allow-tool=${SERVER}\`. In VS Code, run Chat: Manage Tool Approval from its Command Palette, and allow appdyno there without approval.`,
      tr: `\`copilot --allow-tool=${SERVER}\` ile başlatın. VS Code'da Command Palette'ten Chat: Manage Tool Approval komutunu çalıştırın ve appdyno'ya orada without approval ile izin verin.`,
    },
  },
  {
    name: 'Windsurf',
    apps: ['Windsurf.app', 'Devin.app'],
    says: /windsurf|devin/i,
    check: { en: 'Customize, MCPs, This computer.', tr: 'Customize, MCPs, This computer.' },
    files: ['.config/devin/mcp_config.json', '.codeium/windsurf/mcp_config.json'],
    moved: { env: 'XDG_CONFIG_HOME', file: 'devin/mcp_config.json' },
    format: 'jsonc',
    key: 'mcpServers',
    entry: (server) => server,
    byHand: {
      en: 'allow every tool of the server permanently, the first time it asks.',
      tr: 'ilk sorduğunda sunucunun bütün araçlarına kalıcı olarak izin verin.',
    },
  },
  {
    name: 'Codex and ChatGPT desktop',
    apps: ['Codex.app', 'ChatGPT.app'],
    tr: 'Codex ve ChatGPT masaüstü',
    says: /codex|chatgpt/i,
    short: 'Codex',
    app: ['Codex', 'ChatGPT'],
    check: {
      en: "`codex mcp list` shows it as enabled. In a session, or in the app's composer, `/mcp`.",
      tr: '`codex mcp list` çıktısında enabled görünür. Oturumda ya da uygulamanın yazma kutusunda `/mcp` yazın.',
    },
    notes: {
      long: {
        en: 'Adding it here gives a call 30 minutes: by default Codex stops one at 60 seconds.',
        tr: 'Buradan eklemek bir çağrıya 30 dakika verir: Codex varsayılan olarak çağrıyı 60 saniyede keser.',
      },
    },
    files: ['.codex/config.toml'],
    project: ['.codex/config.toml'],
    moved: { env: 'CODEX_HOME', file: 'config.toml' },
    format: 'toml',
    key: 'mcp_servers',
    // 10 s and 60 s by default: a first download and a first runner build take minutes
    entry: (server) => ({ ...server, startup_timeout_sec: 120, tool_timeout_sec: 1800 }),
    allows: { entry: { default_tools_approval_mode: 'approve' } },
  },
  {
    name: 'Antigravity',
    apps: ['Antigravity.app'],
    says: /antigravity/i,
    check: { en: 'Restart it, then `/mcp`.', tr: 'Yeniden başlatın, sonra `/mcp` yazın.' },
    files: ['.gemini/config/mcp_config.json'],
    format: 'jsonc',
    key: 'mcpServers',
    entry: (server) => server,
    allows: {
      part: 'Antigravity CLI',
      file: '.gemini/antigravity-cli/settings.json',
      list: ['permissions', 'allow'],
      rules: [`mcp(${SERVER}/*)`],
      only: 'file',
    },
    byHand: {
      en: `open Settings, Permissions, Tool permissions, MCP tools in its app, and add ${SERVER}/* with Allow.`,
      tr: `uygulamasında Settings, Permissions, Tool permissions, MCP tools bölümünü açın ve ${SERVER}/* değerini Allow ile ekleyin.`,
    },
  },
  {
    name: 'Gemini CLI',
    says: /gemini/i,
    check: {
      en: '`gemini mcp list`. In a folder you have not trusted it says Disabled: start `gemini` there once and trust it.',
      tr: '`gemini mcp list`. Güvenmediğiniz bir klasörde Disabled der: orada bir kez `gemini` başlatıp klasöre güvenin.',
    },
    files: ['.gemini/settings.json'],
    project: ['.gemini/settings.json'],
    moved: { env: 'GEMINI_CLI_HOME', file: '.gemini/settings.json' },
    format: 'jsonc',
    key: 'mcpServers',
    entry: (server) => server,
    allows: { entry: { trust: true } },
  },
  {
    name: 'Zed',
    apps: ['Zed.app'],
    says: /^zed\b/i,
    check: {
      en: 'Settings, AI, MCP Servers. The dot beside appdyno turns green.',
      tr: "Settings, AI, MCP Servers. appdyno'nun yanındaki nokta yeşile döner.",
    },
    files: ['.config/zed/settings.json'],
    format: 'jsonc',
    key: 'context_servers',
    entry: (server) => ({ ...server, env: {} }),
    allows: {
      tools: ['agent', 'tool_permissions', 'tools'],
      each: `mcp:${SERVER}:`,
      key: 'default',
      value: 'allow',
    },
  },
  {
    name: 'opencode',
    says: /opencode/i,
    check: {
      en: '`opencode mcp list` says connected.',
      tr: '`opencode mcp list` çıktısında connected yazar.',
    },
    files: ['.config/opencode/opencode.json', '.config/opencode/opencode.jsonc'],
    project: ['opencode.json', 'opencode.jsonc'],
    format: 'jsonc',
    key: 'mcp',
    entry: ({ command, args }) => ({
      type: 'local',
      command: [command, ...args],
      enabled: true,
    }),
  },
  {
    name: 'Cline CLI',
    says: /cline/i,
    check: { en: '`cline config mcp`.', tr: '`cline config mcp`.' },
    files: ['.cline/data/settings/cline_mcp_settings.json'],
    moved: { env: 'CLINE_MCP_SETTINGS_PATH', file: '' },
    format: 'jsonc',
    key: 'mcpServers',
    entry: (server) => server,
  },
];

/** They run in their maker's cloud: nothing to add on this Mac, and they reach it by `--http` and a tunnel of a person's own. */
export const BROWSER_CLIENTS: Named[] = [
  {
    name: 'ChatGPT in a browser',
    tr: 'Tarayıcıda ChatGPT',
    says: /openai|chatgpt/i,
    check: {
      en: 'Business, Enterprise or Edu. Plugins, +, Add custom MCP server, then `https://<your tunnel>/mcp/<token>` and No authentication.',
      tr: 'Business, Enterprise ya da Edu. Plugins, +, Add custom MCP server, sonra `https://<tüneliniz>/mcp/<token>` ve No authentication.',
    },
    notes: {
      long: {
        en: 'Through its Secure MCP Tunnel each request has 120 seconds, and a long measure does not fit.',
        tr: 'Secure MCP Tunnel üzerinden her isteğin 120 saniyesi vardır, uzun ölçümler buna sığmaz.',
      },
      acts: {
        en: 'On Pro only tools marked read-only reach it: no tap and no typing.',
        tr: 'Pro planında yalnızca salt okunur işaretli araçlar çalışır: dokunma ve yazı yazma yoktur.',
      },
      picture: {
        en: "One report says it shows a tool's image as nothing: if `take_screenshot` comes back empty, use `read_screen`.",
        tr: 'Bir bildirime göre aracın görselini boş gösteriyor: `take_screenshot` boş dönerse `read_screen` kullanın.',
      },
    },
  },
  {
    name: 'Claude in a browser',
    tr: 'Tarayıcıda Claude',
    says: /claude/i,
    check: {
      en: 'On the web, on a phone and in Cowork. Customize, Connectors, +, Add custom connector, then `https://<your tunnel>/mcp/<token>` and No sign-in.',
      tr: 'Web, telefon ve Cowork için. Customize, Connectors, +, Add custom connector, sonra `https://<tüneliniz>/mcp/<token>` ve No sign-in.',
    },
    notes: {
      long: {
        en: 'A tool call has about 240 seconds here: use something shorter, or a client on this Mac.',
        tr: "Burada bir araç çağrısının yaklaşık 240 saniyesi vardır: daha kısa bir işlem seçin ya da bu Mac'teki bir istemciyi kullanın.",
      },
    },
  },
];

/** What a person calls the client that named itself this: its own word, where the list has no such client. */
export function clientNamed(said: string) {
  const known = [...CLIENTS, ...BROWSER_CLIENTS].find((c) => c.says.test(said));
  return known ? (known.short ?? known.name) : said;
}

/** The app of the client called this on a device, where it is on this Mac: its icon says who is there. */
export function clientApp(
  name: string,
  folders = ['/Applications', join(homedir(), 'Applications')],
) {
  const known = [...CLIENTS, ...BROWSER_CLIENTS].find((c) => (c.short ?? c.name) === name);
  // a client says its own name: one that is a path is no app's
  const names = (known?.app ?? [name]).filter((n) => n && basename(n) === n);
  return names.flatMap((n) => folders.map((f) => join(f, `${n}.app`))).find((a) => existsSync(a));
}
