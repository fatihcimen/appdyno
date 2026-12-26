# Connecting a client

[Türkçe](clients.tr.md)

appdyno runs on your Mac, beside the phone or simulator it drives. A client is the app you talk to, such as Claude Code or Cursor, and it reaches appdyno by MCP, the Model Context Protocol. This page says how to join the two, client by client, and how to get a phone ready from nothing. What each client offers was read from its own documentation on 2026-11-04. They change often, so if a menu has moved, trust the client's page. Phone settings are named as stock Android and iOS name them; a maker or a version may name them otherwise.

Most clients start appdyno themselves on your Mac, and once it is installed that needs no network. There is one exception: without the Mac app, the first Android trace downloads its trace processor, once. A client that lives in a browser cannot start anything on your Mac, and that is the hard case.

| client                                      | how it reaches appdyno                         | start at                                      |
| ------------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| Claude Code, Claude Desktop                 | runs it on your Mac                            | [Clients on this Mac](#clients-on-this-mac)   |
| Codex, the ChatGPT desktop app              | runs it on your Mac                            | [Clients on this Mac](#clients-on-this-mac)   |
| Cursor, VS Code, Devin Desktop, Antigravity | runs it on your Mac                            | [Clients on this Mac](#clients-on-this-mac)   |
| Gemini CLI, Zed, opencode, Cline            | runs it on your Mac                            | [Clients on this Mac](#clients-on-this-mac)   |
| ChatGPT in a browser                        | a tunnel you run, on Business, Enterprise, Edu | [ChatGPT in a browser](#chatgpt-in-a-browser) |
| Claude in a browser, on a phone, in Cowork  | a tunnel you run                               | [Claude in a browser](#claude-in-a-browser)   |

Then get your device ready: [Android](#an-android-phone-or-emulator), [iPhone or simulator](#an-iphone-or-a-simulator). If something fails, see [When it does not work](#when-it-does-not-work).

## Install appdyno

The Mac app is for most people, and needs no terminal. The npm package is for CI and for developers. Both run the same code.

### The Mac app

You need a Mac with Apple silicon and macOS 13.5 or newer. You do not need Node, and the app itself needs no Xcode: it carries its own Node, the Android agent and its window. An iOS simulator or an iPhone still needs Xcode, and Android needs adb, as below.

```sh
brew install --cask fatihcimen/appdyno/appdyno
```

Or, with no terminal, download `Appdyno-<version>-arm64.dmg` from the [releases](https://github.com/fatihcimen/appdyno/releases), open it, and drag Appdyno to Applications. Then:

1. Open Appdyno. The hub opens, and an icon stays in the menu bar with your devices. The Dock shows Appdyno only while a window is open. The first time, the hub's room shows a welcome with the three first steps, each with the button that does it and a tick once it is done, wherever you did it: run a device, connect your AI client, try a prompt. Skip puts it away, and Help → Welcome shows it again.
2. If you want an AI client to drive your devices, open AI Clients in the sidebar and choose Add beside the one you use. Restart that client, and ask it to list the devices. The app works without one.

**The first open.** A release is signed with a Developer ID and notarized by Apple, so a double click opens it. macOS asks once whether to open an app from the internet: click Open.

**A build that is not notarized**, such as one made from a checkout and copied to another Mac, will not open with a double click. On macOS 15 and later macOS says it could not verify the app: click Done, then open System Settings, Privacy & Security, scroll down, click Open Anyway and enter your password. On macOS 13 and 14, Control-click the app, choose Open, and confirm. Either is asked once.

**Android** needs adb, which the app does not carry: Google's terms keep it out, and it holds LGPL code. In the menu bar, Get adb for Android downloads Google's own platform-tools, 16 MB, and checks them against a pinned hash, once you accept Google's terms. If Android Studio or `ANDROID_HOME` already gives you adb, the app uses that, and the item does not appear.

**In the menu bar**, Add to PATH makes `appdyno` work in every terminal, with a link at `/usr/local/bin/appdyno`, and macOS may ask for your password. Add to All AI Clients shows what it would change and does what `appdyno install` does. If you move the app, your clients and the link follow it the next time you open it.

### The npm package

You need a Mac, or Linux for Android alone (see [On Linux](../../README.md#on-linux)), and Node 22 or newer. Check with `node --version`; if it says "command not found", install the LTS from [nodejs.org](https://nodejs.org/).

```sh
npm install -g appdyno     # installs the appdyno command
appdyno doctor             # says what is here and what is missing
```

`npx -y appdyno install` adds appdyno to your clients with nothing installed first, but then every client start asks npm for the latest release, unverified: see [Keep appdyno current](#keep-appdyno-current). To build appdyno from a checkout, see [CONTRIBUTING.md](../../CONTRIBUTING.md).

## Keep appdyno current

`appdyno update` moves to a newer release. The command line and the MCP server never look for one by themselves, as a look is a network call and appdyno has no telemetry. The Mac app looks, as below.

```sh
appdyno update --check     # what is installed, what is latest, what would happen; changes nothing
appdyno update             # verifies the latest release, then upgrades to it
```

It verifies before anything on your Mac changes, and there is no flag to skip this. The exact version goes into a temporary folder with none of its scripts run, and `npm audit signatures` checks it there. npm must have verified a provenance attestation for that release itself, not only for a dependency, and the attestation must say the release was built from appdyno's own repository. Otherwise the release is refused, with a code and a hint, and your version stays.

This takes npm 11.12 or newer, even if pnpm installed appdyno, because older versions do not say which package they verified. Node 22 comes with an older one, so run `npm install -g npm@latest` first.

It then upgrades with whatever installed appdyno. npm installs the tarball it verified, from its own cache; pnpm is told that exact version and npm's own registry (`npm config get registry`), so a mirror of pnpm's own settings is not asked. `appdyno doctor` shows which, with the version and the folder.

| installed with               | `appdyno update`                                                                |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `npm install -g`, any prefix | upgrades with npm, in that prefix, from the copy it just verified               |
| `pnpm add -g`                | upgrades with pnpm, to that exact version, which pnpm downloads again itself    |
| the Mac app                  | replaces the app: see below                                                     |
| another package manager      | refuses: upgrade it with that manager                                           |
| a one-off `npx`              | refuses: see below                                                              |
| a source checkout            | refuses: `git pull`, then `pnpm install && pnpm build`                          |
| anything else                | refuses: upgrade it with what installed it, or install it with `npm install -g` |

A failed install leaves the old version working. `update` never moves to an older version, and never to a prerelease, even when the registry's `latest` points at one.

**The Mac app** updates itself with the same guarantee, with Check for Updates in the Appdyno menu of its window or in its item in the menu bar, or `appdyno update`. It looks for one when it opens, then once a day by the clock, an hour at most after a day has passed or as the Mac wakes, and offers a newer release once, on its window: nothing is installed until you click Install and Restart. Asked by hand, it also says when you are up to date, and why it cannot update a copy run from its disk image. Check for updates automatically, in Settings › General, turns the look off. About Appdyno says the version and how the copy is updated. The look reads only the small signed file described next, and sends nothing of yours. A release publishes a small file, its appcast, signed with a key whose public half is in your app. The app believes nothing else: it downloads the disk image that file names, checks its hash and size, unpacks it beside the app, and checks its code signature, that it is the same program from the same signer, and that it is the version signed. Only then does it swap the two. If any of this fails, your app stays as it was, and a build made with no update key refuses to update at all. Open the app again afterwards.

**A client that runs `npx -y appdyno mcp`.** npx asks the registry at each start and moves to the latest release by itself, with none of the checks above. If appdyno is installed globally, npx runs that install instead. So run `npm install -g appdyno` once: what your clients run then changes only when you run `appdyno update`.

**After an update.** A running MCP server keeps the old code until its client restarts it, so restart the client. The Android agent and the iOS runner need nothing: each is replaced by its hash at the next connection, and a release with a new iOS runner fetches it once on first use on a simulator, or builds it, which takes a few minutes, as [below](#an-iphone-or-a-simulator) says.

## Clients on this Mac

`appdyno install` finds the clients on this Mac and adds appdyno to the ones you pick. It changes that one entry, keeps a backup beside the file, and writes nothing with `--dry-run`.

```sh
appdyno install --dry-run  # shows what it would change
appdyno install            # asks which; --yes takes all of them
```

Restart the client after this: most read their list only when they start. `appdyno install --remove` takes the entry out.

A client that is not found has not created its folder yet: open it once, or add the entry by hand as below. Every one of them runs the same thing:

```json
{ "command": "npx", "args": ["-y", "appdyno", "mcp"] }
```

Flags go at the end of `args`. For example `"--device", "emulator-5554"`, or `"--allow-apps", "com.example.app"`. See [Server options](../reference/cli.md#server-options).

### From the hub

**Connect a Phone**, in the **+** menu over the hub's sidebar, takes a phone through USB debugging or Trust, one step at a time, by what the phone itself says. It asks only what the phone in your hand needs, and offers AI Clients when it is done. **Tools** adds this server to every client at once: Add to All AI Clients shows the lines first.

**AI Clients** in the hub's sidebar lists every client here, each as it truly stands:

| it says                                | what that means                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| Last call, with when                   | it has really called a tool here. Whether it runs now is not known               |
| Added, restart it                      | its entry is there and no call has come yet                                      |
| Not added                              | it is on this Mac, with nothing of appdyno's                                     |
| Its settings file cannot be edited     | `install` will not touch a file it cannot read, and says why                     |
| Not installed on this Mac              | it has no file or folder here, and is listed under Not on This Mac: open it once |
| Runs in a browser: nothing to add here | see [Clients in a browser](#clients-in-a-browser)                                |

**Add** and **Remove** go by the code of `appdyno install`. The exact lines show first, and nothing is written until the second click. Only that entry changes, and a backup stays beside the file. **Undo** takes that one entry back, flags and all, and does not restore the backup, as a client may have written its file since.

**Test** checks four things in turn, each on a line of its own as it is found: Appdyno is in the client's settings file, what that entry runs starts and lists its tools, when the client last called a tool, and which device is free for it to read. Up to there it only lists the devices and touches none. **Read Its Screen**, beside that device's name, has the client's own server read that one screen, which shows that the whole way to a device works. The device is the one you last chose in the sidebar; otherwise a simulator or an emulator that runs and that nobody holds, never a phone you did not choose. Where a step fails, Test says at which one and what to do next. Its own calls do not count as the client's. For a client in a browser it asks the server on this Mac for its tools and reads no screen, as a call would take the server from your client.

A client opened from the Dock is tried with the short `PATH` the Dock gives it, and an entry that runs a command by name is said to fail there, untried, with Update beside it, which writes the command's full path and a `PATH` with Node. A client a terminal starts is tried with your terminal's `PATH`: the app asks your login shell for it once, so it finds what Homebrew, nvm, mise, Volta or Bun put there. A command it still cannot find is said by name, with where it looked.

How it knows: the server keeps, for each client, the name and version it gave, whether it came over stdio or HTTP, and the time of its last call, in `~/Library/Caches/appdyno/clients`, and nothing it sent. A client that is not in this list still gets a row of its own once it has called. The names were read from each client's own call where one could be made: see [What this was tried on](#what-this-was-tried-on). Taking a client out forgets its calls.

The name a client gave is also what the status capsule says while it drives a device.

**Help** in the sidebar, or command-?, has prompts by goal, filled with the device and app you last had in front, each saying what it does to the device.

### Claude Code

1. Run `appdyno install`, or by hand: `claude mcp add --scope user --transport stdio appdyno -- npx -y appdyno mcp`
2. Check: `claude mcp list` should say `appdyno: ... ✔ Connected`. In a folder you have not trusted it says `Not checked`: start `claude` there once and trust it. Inside a session, `/mcp`.
3. Try it: ask "list the devices".

`--scope user` makes it available in every project. Without it the server is added to the current folder only.

A permission saved for a tool by a name from before 1.3.0, such as `mcp__appdyno__screen`, no longer matches a tool: allow the whole server instead, as `mcp__appdyno` in `permissions.allow` of `~/.claude/settings.json`, or of a project's `.claude/settings.json`: see [Upgrading from 1.2](upgrade-1.3.md#saved-permissions).

### Claude Desktop

For the chat in the desktop app. It does not read Claude Code's list, or the other way round.

1. Run `appdyno install`. By hand: Settings, Developer, Edit Config opens `~/Library/Application Support/Claude/claude_desktop_config.json`. Add this and save:

   ```json
   {
     "mcpServers": {
       "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"] }
     }
   }
   ```

2. Quit the app completely (Cmd-Q) and open it again. Closing the window is not enough.
3. Check: the + at the bottom of the chat box, then Connectors. appdyno is listed with its tools.

This is the first place to look if it fails with "spawn npx ENOENT" or a server that stays disconnected: see [An app cannot find npx or adb](#an-app-cannot-find-npx-or-adb). The vendor gives a call about 3 to 4 minutes here, so run `appdyno ios build` before a first iOS use.

Or install it from one file, a desktop extension. Each release carries `appdyno-<version>.mcpb`, which holds the server, its agents and an icon, so no `npx` stands between the app and appdyno.

1. Download it from the [latest release](https://github.com/fatihcimen/appdyno/releases/latest) and open it with the app, which shows an installation dialog.
2. Fill in the form, or leave it empty. It has 5 fields: the devices it may drive, the apps it may touch, the links it may open, the folders it may write in and the groups of tools it lists. They are `--allow-devices`, `--allow-apps`, `--allow-urls`, `--allow-write` and `--toolsets` of [Server options](../reference/cli.md#server-options), and an empty field is the same as leaving its flag out.
3. Check as above: appdyno is listed with its tools.

The file is not signed. It needs Node 22 or newer, as the npm package does. Use the file or the entry above, not both, as each starts a server of its own.

The file brings no `appdyno` command and no entry to edit. It finds `adb` in `ANDROID_HOME`, then in Android Studio's SDK, `~/Library/Android/sdk`, then one that `appdyno tools install adb` downloaded, then on the `PATH`. Before a first iOS use, `npx -y appdyno ios build` builds the helpers for it too, when both are the same version: a build is kept by the sources it was made from, not by the copy that made it.

### Codex and the ChatGPT desktop app

The Codex command line, its editor extension and the ChatGPT desktop app share one file, `~/.codex/config.toml`, so one entry reaches all three. appdyno runs on your Mac, in threads that run locally.

1. Run `appdyno install`. It says `Codex and ChatGPT desktop`. By hand, add this to the file:

   ```toml
   [mcp_servers.appdyno]
   command = "npx"
   args = ["-y", "appdyno", "mcp"]
   startup_timeout_sec = 120
   tool_timeout_sec = 1800
   ```

   In the app: Settings, MCP servers, Add server, STDIO, then Restart. Add the two timeouts to the file afterwards.

2. Check: `codex mcp list` shows it as `enabled`. In a session, or in the app's composer, type `/mcp` to see what is connected.

The two times matter. Their defaults are 10 and 60 seconds, and a first run or a first runner build takes minutes: the client would give up and start over each time. `appdyno install` sets them and keeps any you set yourself.

### Cursor

1. Run `appdyno install`, or add the entry under `mcpServers` in `~/.cursor/mcp.json`.
2. Check: in Cursor's Output panel (Cmd-Shift-U), choose MCP Logs.

### VS Code

1. Run `appdyno install`. By hand, run "MCP: Open User Configuration" from the command palette and add this. Note the key is `servers` here, and it needs `type`:

   ```json
   {
     "servers": {
       "appdyno": { "type": "stdio", "command": "npx", "args": ["-y", "appdyno", "mcp"] }
     }
   }
   ```

2. Accept the prompt that asks whether you trust the server.
3. Check: Chat: Open Customizations, then MCP Servers.

### Devin Desktop, formerly Windsurf

1. Run `appdyno install`. It says `Windsurf`, and writes `~/.config/devin/mcp_config.json`, or the older `~/.codeium/windsurf/mcp_config.json` if that is the one you have. The key is `mcpServers`.
2. Check: Customize, MCPs, This computer.

### Antigravity

Antigravity replaced Gemini CLI in June 2026.

1. Run `appdyno install`, or add the entry under `mcpServers` in `~/.gemini/config/mcp_config.json`.
2. Restart it, then check with `/mcp`.

### Gemini CLI

1. Run `appdyno install`, or `gemini mcp add -s user appdyno npx -y appdyno mcp`. It keeps the entry in `~/.gemini/settings.json`.
2. Check: `gemini mcp list`. In a folder you have not trusted it says `Disabled`: start `gemini` there once and trust it.

### Zed

1. Run `appdyno install`, or add this to `~/.config/zed/settings.json`:

   ```json
   {
     "context_servers": {
       "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"], "env": {} }
     }
   }
   ```

2. Check: Settings, AI, MCP Servers. The dot beside appdyno turns green.

### opencode

1. Run `appdyno install`, or add this to `~/.config/opencode/opencode.json`:

   ```json
   {
     "mcp": {
       "appdyno": { "type": "local", "command": ["npx", "-y", "appdyno", "mcp"], "enabled": true }
     }
   }
   ```

2. Check: `opencode mcp list` says `connected`.

### Cline

1. For the command line, run `appdyno install`, which writes `~/.cline/data/settings/cline_mcp_settings.json`. In the editor extension: MCP Servers icon, Configure, Configure MCP Servers, and add the entry under `mcpServers`.
2. Check: `cline config mcp`.

### Any other client

Look for "MCP" in its settings. If it takes a command, give it the one above. Most take this shape; a few use another word for `mcpServers`:

```json
{
  "mcpServers": {
    "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"] }
  }
}
```

## On CI or a shared Mac

Start a server nobody watches with `--locked`: in a CI job, or on a Mac several people use. It is the setting to recommend there. It starts only with the three allow lists, `--allow-devices`, `--allow-apps` and `--allow-urls`, and with none of the flags that let more go ahead unasked. It refuses what loses data, a build, a flow's `prepare`, the project's `cleanup`, `inspect_app` `web_eval` and `set_device` `certificate`, and asks nobody, as a client there may answer a question by itself. [SECURITY](../../SECURITY.md#--locked) says what each part holds.

```sh
appdyno mcp --locked --allow-devices '^emulator-5554$' --allow-apps com.example.app --allow-urls '^example:'
```

A run that needs an app's data cleared or the app built does it before the server starts, with the platform's own tools. `appdyno test` is a person's own command, and runs the flows a CI file names as that file says.

## Clients in a browser

These run in their maker's cloud, so they cannot start a program on your Mac, and they cannot see `127.0.0.1`. To reach appdyno they need a way in, and appdyno opens none itself: no service of ours sits in between, and any tunnel is one you run and stop.

**Read this first. Whoever has the address and the token drives your devices.** Not just one app: they can read whatever a screen shows, type, install and remove apps, open links, change settings, and read and write files on this Mac where a tool takes a path (`record_session`, `check_screen`, `run_flow`, `manage_app install`). The client's maker sees what the tools return, so assume it sees the screen.

Before you open a tunnel:

- Use a test device with test accounts, and nothing real on it.
- Limit the server: `--allow-devices`, `--allow-apps`, `--allow-urls`.
- Stop the tunnel when you are done.
- If the address or the token got out, stop the server and start it with a new token.

### The HTTP server

The hub does all of this from AI Clients, under HTTP Server. Start Server runs the same command in a process of its own, from port 8765 or the next free one, and says the address. The token stays hidden until you ask, it goes to the server by its environment, and it is kept in the state folder with mode 0600, so a saved connector goes on working. New Token replaces it, for a token that got out. The server ends with the hub, however the hub ends.

By hand, `appdyno mcp --http` serves the same tools over MCP's Streamable HTTP. It is off unless you ask for it, and only listens on this Mac:

```sh
export APPDYNO_HTTP_TOKEN=$(openssl rand -hex 32)
appdyno mcp --http 127.0.0.1:8765 --allow-devices '^EXAMPLE0SERIAL$'
```

It prints the address and what to send. With no `APPDYNO_HTTP_TOKEN` it makes one and prints it, and the next start makes another, which a saved connector will no longer match. Keep your own in a password manager. There is no flag for the token, as a flag would show in `ps`.

The token goes either way, and a client uses the one it can:

- a header: `Authorization: Bearer <token>`, on `http://127.0.0.1:8765/mcp`
- the address: `http://127.0.0.1:8765/mcp/<token>`, for a client with no field for a header

A token in the address is a weaker place for it: it lands in the tunnel's logs and in the client's saved settings. ChatGPT and most Claude accounts leave no other way.

A check, before any tunnel:

```sh
curl -i -X POST http://127.0.0.1:8765/mcp      # 401: it is there, and it wants the token
npx @modelcontextprotocol/inspector --cli "http://127.0.0.1:8765/mcp/$APPDYNO_HTTP_TOKEN" \
  --transport http --method tools/list          # lists the tools
```

Then run a tunnel of your choice to `http://127.0.0.1:8765`, and use the HTTPS address it gives you. The tunnel must pass a streamed answer on as it comes: some quick, unnamed tunnels hold it back until it ends, so use a named one.

**One client at a time.** Once a client has called a tool, it holds the server until 10 minutes after its last call. Another client is refused with a 409 that names the holder, at its call even if it connected first, and a client that has only listed the tools holds nothing, so a health check does not get in the way. When the 10 minutes are up, or you stop the server, whatever it changed on the device goes back, as it does when a client on this Mac quits. There is one context, not one per client: a second window of the same client shares it. To drive two devices from two clients, run two servers on two ports.

If a connection breaks in the middle of a call, the call stops on the device.

### ChatGPT in a browser

ChatGPT in a browser reaches remote servers only. It connects to one under Plugins, and it can send no token: its form offers OAuth, No authentication, or both.

| plan            | what you get                                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Business        | everything. Only an admin or owner can add the server                                                                                                                                                        |
| Enterprise, Edu | everything. An admin decides who can add it                                                                                                                                                                  |
| Pro             | only tools marked read-only: `list_devices`, `read_screen`, `check_element` and `read_logs`. No `tap_screen`, no typing, and no `use_device`, so start the server with `--device` or with one device allowed |
| Plus, Free      | OpenAI's pages do not say. Plan on it not being there, and use the desktop app                                                                                                                               |

The desktop app has none of this: it runs appdyno on your Mac. [Use that](#codex-and-the-chatgpt-desktop-app) if you can.

**The way we suggest: OpenAI's Secure MCP Tunnel.** It opens no port and needs no public address, and it carries appdyno over stdio, so no HTTP server is involved. It needs an OpenAI Platform organization, personal or a company's.

1. In [Platform tunnel settings](https://platform.openai.com/settings/organization/tunnels), create a tunnel and note its `tunnel_id`. Create a runtime API key. Link the tunnel to your ChatGPT workspace, or it will not appear there.
2. On your Mac:

   ```sh
   brew install openai/tools/tunnel-client
   export CONTROL_PLANE_API_KEY="sk-..."
   tunnel-client init --sample sample_mcp_stdio_local --profile local-stdio \
     --tunnel-id tunnel_0123456789abcdef0123456789abcdef \
     --mcp-command "npx -y appdyno mcp --allow-devices '^EXAMPLE0SERIAL$'"
   tunnel-client doctor --profile local-stdio --explain
   tunnel-client run --profile local-stdio
   ```

3. Leave it running. In [ChatGPT Plugins](https://chatgpt.com/plugins): the + button, Add custom MCP server, a name, Connection: Tunnel, your tunnel, Authentication: No authentication. Accept the warning, then Create as a plugin.
4. Install the plugin. In a new conversation type `@`, pick appdyno, and ask it to list the devices.

Each request has **120 seconds, however much progress it reports**, and 10 MiB. Long measures and a first runner build do not fit: run `appdyno ios build` first.

**With a tunnel of your own.** Start the [HTTP server](#the-http-server) and a tunnel, then add the custom server with Server URL `https://<your tunnel>/mcp/<token>` and No authentication. Anyone with that URL is in, so treat it as a password.

ChatGPT asks you to confirm each write action by default. Changing that on a phone's tools is your choice to make. One report says it shows a tool's image as nothing: if `take_screenshot` comes back empty, use `read_screen`.

### Claude in a browser

This covers Claude on the web, on a phone, in Cowork, and any connector in the desktop app. Custom connectors are on every plan (Free has one), and Claude connects from its own cloud, not from your device. So the server must be reachable from the public internet, by a tunnel of yours. Local files like `claude_desktop_config.json` do not count here. [The desktop app](#claude-desktop) runs appdyno on your Mac, with no tunnel: use that if you can.

1. Start the [HTTP server](#the-http-server) and a tunnel.
2. Customize, Connectors, +, Add custom connector.
3. Give it a name and the address `https://<your tunnel>/mcp/<token>`.
4. Authentication: **No sign-in**. Add it.
5. In a chat: +, Connectors, turn it on, and ask it to list the devices.

On Team and Enterprise an Owner adds it, under Organization settings, Connectors.

Claude's pages disagree on one point. Its help article shows a **Request headers** field for a fixed token; its developer pages say the field is a beta for a limited set of organizations. If you see the field, use the plain address `https://<your tunnel>/mcp` and the header `Authorization: Bearer <token>`, which keeps the token out of the address.

A tool call has about 240 seconds, and an answer about 150,000 characters. Claude's own MCP tunnels are an Enterprise preview that needs OAuth on the server, so they are not a way in for appdyno.

## An Android phone or emulator

You need `adb`, Android's tool for talking to a device.

1. Install it. Either [Android Studio](https://developer.android.com/studio), which puts it where appdyno looks, or Google's platform-tools, by `appdyno tools install adb --accept-license`, which says you accept Google's terms.
2. On the phone, turn on developer options: Settings, About phone, tap **Build number** seven times. On a Xiaomi it is **OS version**.
3. In Settings, Developer options, turn on **USB debugging**. On a Xiaomi turn on **Install via USB** and **USB debugging (Security settings)** too.
4. Connect the cable. Unlock the phone, and answer **Allow** on the question it asks.
5. Check: `appdyno devices` lists the phone as `device`. `unauthorized` means the question was not answered: look at the phone. An empty list usually means a charge-only cable.
6. Check again: `appdyno doctor --serial <serial>`.

No phone? Create a virtual device in Android Studio's Device Manager and start it. `appdyno devices` lists it as `emulator-5554`.

appdyno installs its own agent on the device the first time it is used. A Xiaomi asks on its screen before each new install, and appdyno answers that one question for an install it started. See [Reaching a phone](../reference/tools.md#reaching-a-phone).

## An iPhone or a simulator

Install [Xcode](https://apps.apple.com/app/xcode/id497799835) from the App Store, open it once, and accept what it asks. Run `appdyno doctor` to confirm it was found.

**A simulator needs nothing more**, no account and no signing. Open one with Xcode's Simulator app, or ask your client to boot one. The first action that needs appdyno's helper fetches the one its release built, under 1 MB, from the release's page on GitHub, and uses it only if its sha256 is the one the package carries. With no helper on the Mac, that first answer came in 5 s, and in 21 s when the helper was built instead, on a Mac whose Xcode had built it before; one that never has takes a few minutes.

appdyno builds the helper, and says why in one line, where the release's cannot be used: the download fails or has another sha256, the Mac is an Intel one, its Xcode is more than one major version from the release's, or the fetched helper does not start. One built by Xcode 26.5 ran under Xcode 27.2, and one built by 27.2 under 26.5. `--no-fetch` on the server or on `appdyno ios build`, or `APPDYNO_NO_FETCH=1`, asks the network for nothing and builds. `appdyno doctor` says whether the helper here was fetched or built.

The fetch is a download of a public file and sends nothing of yours: GitHub sees the address it comes from, and the release and the helper's sources in the file's name. It is not telemetry, and nothing is sent when the helper is already here. To get the helper ahead of time:

```sh
appdyno ios build
```

**An iPhone** needs a little more, because a phone only runs code signed for that phone.

1. Connect it by cable, unlock it, and answer **Trust** on the question it asks.
2. On the phone: Settings, Privacy & Security, **Developer Mode**, on. The phone restarts and asks you to confirm. The switch appears after the phone has been connected to Xcode once.

On iOS 27 and later that is all. With no runner signed for it, the phone is driven with nothing installed on it: its screen is read from its picture and touched by its own input services, and the first answer says so. A read takes about 1.5 s where the runner takes 0.1 s, and measuring needs the runner: see [An iPhone with nothing installed](../reference/tools.md#what-each-platform-can-do). For the runner, and on iOS 26 and earlier:

3. In Xcode: Settings, Accounts, +, and sign in with your Apple ID. Xcode keeps its password; appdyno never sees it.
4. `appdyno ios build`. It builds the runner and signs it for each iPhone on a cable, with the team Xcode holds, and says which. With more than one team it asks you to choose: see [Signing by a team](#signing-by-a-team).
5. Ask your client to read the screen. The first time, keep the phone unlocked. If it says the developer is not trusted: on the phone, Settings, General, VPN & Device Management, the developer, **Trust**.
6. Check: `appdyno doctor` lists the phone with no warning.

### What signing means

appdyno puts a small test app on the phone, the runner. iOS runs it only with two things, both from Apple:

- an **identity**: your development certificate, with its private key in the login keychain
- a **provisioning profile**: a file that names the identity, this phone, and the app id

appdyno finds a profile that is installed, or one Xcode made for appdyno before. It passes over an identity the keychain lists as revoked or expired, and a profile that has expired; where nothing is left, its answer names each one passed over and why. Where none fits, it asks Xcode to make one with the team's account, as Xcode does when you build an app for the phone. `appdyno doctor` only reads: it says what the first session would make, and makes nothing.

### Signing by a team

The team that signs the runner is, in this order: the one a program gives (`signing: { team }`), `APPDYNO_IOS_TEAM`, or the one you chose:

```sh
appdyno ios team             # the kept team, and the teams Xcode holds, by their ids
appdyno ios team ABCDE12345  # sign with this one from now on
appdyno ios team --forget
```

With none of these, appdyno uses the only team Xcode's accounts hold, says so once, and keeps it. With several, it never guesses: the answer lists their ids and asks you to choose. A team's id has 10 characters; `appdyno ios team` lists them, and none of their names. A client that starts appdyno does not see your shell's variables, so a variable goes in the entry's `env`.

Xcode makes the runner's profile for this phone, and registers the phone with the team. appdyno asks for it under the team's own app id, `dev.appdyno.runner.` and the id in lower case, as an app id is one team's: a paid team's Xcode gave its wildcard team profile instead, which lasts a year, and a free Personal Team's lasts 7 days. When a session opens the phone and its profile has less than a day left, appdyno asks Xcode for it again; with a newer one it signs the runner anew and says so in one line, and with none it goes on with the one that still signs, says why, and asks at the next session. Where Xcode meets one of the account's limits, as a free team's 10 new app ids in 7 days, the answer quotes Xcode's line and says what the limit is. The first time a free team's runner starts, the phone may refuse it until you trust its developer: the answer says where, and Connect a Phone shows the step.

This was run with a paid team, on an iPhone on iOS 27.2: Xcode made the profile, the runner signed with it answered, and a renewal asked Xcode again. A free Apple ID has not been tried yet, nor a profile really near its end.

### With a paid Apple Developer account, a wildcard profile

The way that needs no account in Xcode.

1. Xcode, Settings, Accounts, your team, Manage Certificates, +, **Apple Development**.
2. At [developer.apple.com](https://developer.apple.com/account/resources/devices/list), under Devices, add the phone's id.
3. Under Identifiers, add an App ID, type **Wildcard**, `*`.
4. Under Profiles, add **iOS App Development**, choose the wildcard id, your certificate and the phone. Download it and double-click it.
5. Check: `appdyno doctor`.

If profiles of more than one team fit the phone, none is taken until you name its team with `appdyno ios team`.

### Naming a profile yourself

For a build machine, or a Mac with several:

```sh
export APPDYNO_IOS_PROFILE=/path/to/runner.mobileprovision
export APPDYNO_IOS_KEYCHAIN=/path/to/build.keychain-db
export APPDYNO_IOS_KEYCHAIN_PASSWORD=...
```

A profile named this way is used as it is and never made again: with less than an hour left it signs nothing, and the answer says so.

## Goals

Three goals give an agent the calls it needs in order, as MCP prompts: `reproduce_bug`, `check_slowdown` and `make_regression_test`. A client that shows prompts lists them under appdyno. Asking for one opens that goal on the device in use, or on the one its `device` names, selects the `app` it names as `use_device` does, and answers with its steps: each call with its arguments filled in, what shows the step done, and which steps are a person's. `app` names the app, `measure` what `check_slowdown` measures (`launch`, `scroll`, or a `.flow` file), and `flow` the file `make_regression_test` works on: each of these two begins only with its own. A prompt is not in the list of tools, so a client that never asks for one pays nothing for it. A server started with `--toolsets` offers each goal whose tools it lists: `reproduce_bug` takes `core`, `device`, `evidence` and `network`, `check_slowdown` `device`, `evidence` and `perf`, and `make_regression_test` `core`, `device` and `evidence`.

A client with no prompts gets the same text from the command line:

```sh
appdyno goal reproduce_bug --device emulator-5554
appdyno goal check_slowdown --measure launch --app com.example.shop
appdyno goal make_regression_test --flow flows/checkout.flow
```

A goal keeps what it makes in a folder of the project, `appdyno-repro`, `appdyno-perf` or `appdyno-test`, under the time it began, or in appdyno's state directory where it may not write in the project. A step is done when what it leaves is there, read from the device and the folder: a flight recorder running, `repro.flow` that reads as a flow, two runs that passed since the flow last changed. Nothing ticks a step because someone said it was done, but the steps that are a person's word, as taking the command for CI. A device has one goal open at a time: asking for another, or for the same one on another `flow`, `measure` or `app`, opens nothing and says what is open. Asking for the same one again goes on with it, its done steps marked, and `new` set to `yes` (`--new` on the command line) closes what is open and begins the goal asked for. Reproduce a bug ends on `record_session` `write` into its folder, which writes the reproduction's page and its `run.json` (see [Evidence](evidence.md)), so the folder an agent leaves is the one a person's Review and Share leaves in the hub. **Did this change slow it down?** holds its runs to the baselines of the server that took the goal up, `.appdyno/perf` in its project or where `APPDYNO_PERF_DIR` says: the hub's Compare and Find Why read them there, wherever the hub was opened from.

Where a step names something a device does, the text says whether [How the tools were tested](../reference/tools-tested.md) records a run of it on that kind of device, as "the flight recorder: verified on an emulator, 2026-11-17", or the code supports it and no run is recorded yet, as "the flight recorder: supported, not yet run on an iPhone".

## When it does not work

### An app cannot find npx or adb

An app opened from the Dock does not read your shell's setup. It has a short `PATH` that holds no Node or adb a package manager or a version manager installed, which gives `spawn npx ENOENT`, a server that stays disconnected, or `adb: not found`.

Find where they are, in a terminal:

```sh
command -v npx node adb
```

Add and Update in AI Clients do this for a client opened from the Dock, from the `PATH` your terminal has. By hand, give the entry the full path of `npx`, and a `PATH` that holds `node` and `adb` too. The full path alone is not enough, as `npx` itself needs to find `node`:

```json
{
  "mcpServers": {
    "appdyno": {
      "command": "/usr/local/bin/npx",
      "args": ["-y", "appdyno", "mcp"],
      "env": { "PATH": "/usr/local/bin:/usr/bin:/bin" }
    }
  }
}
```

`ANDROID_HOME` goes in `env` the same way, as do `APPDYNO_IOS_TEAM` and the others. Then fully restart the app. `appdyno install` leaves these additions alone.

### Everything else

| what you see                                  | what it means, and what to do                                                                                                                                                                |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the client lists no tools, and shows no error | restart it: most read their list once. Then look in its log, and run `appdyno doctor`                                                                                                        |
| `no connected device this server may drive`   | `appdyno devices` lists none, or `--allow-devices` shuts it out                                                                                                                              |
| `more than one device this server may drive`  | ask your client to use the device you mean, or add `--device` to the entry                                                                                                                   |
| `is held by pid ...`                          | another program drives that device. Stop it, or use `--share`                                                                                                                                |
| `no signing for the iPhone runner`            | see [An iPhone or a simulator](#an-iphone-or-a-simulator)                                                                                                                                    |
| `DEVICE_LOCKED`                               | `set_device unlock` where `list_devices` says a passcode is saved; else ask the person to unlock the phone, or to give its passcode, and save it with `set_device passcode`. Never guess one |
| a first call on iOS fails or times out        | the runner is still building and the client gave up: run `appdyno ios build`, then try again                                                                                                 |
| a call stops at 60 seconds in Codex           | add `tool_timeout_sec` [to its entry](#codex-and-the-chatgpt-desktop-app)                                                                                                                    |
| a call stops at 120 seconds in ChatGPT        | the Secure MCP Tunnel's limit. It cannot be raised: use something shorter, or the desktop app                                                                                                |
| a call stops at about 4 minutes in Claude     | the hosted limit. Use something shorter, or Claude Code                                                                                                                                      |
| `401` on the HTTP server                      | no token, or the wrong one. A client that sends none needs the token in the address                                                                                                          |
| `403 requests from ... are not accepted`      | a web page or a client that sent an `Origin` header not of this server. It is in the server's log                                                                                            |
| `409 this server serves one client at a time` | another client holds it, as the message says. Wait 10 minutes from its last call, or restart the server                                                                                      |
| `address already in use`                      | the port is taken: pick another                                                                                                                                                              |
| a connector will not add, or sees no tools    | `curl -i -X POST https://<your tunnel>/mcp` should give 401. Anything else means the tunnel is not reaching the server                                                                       |
| a connector worked and now fails              | the server restarted with a generated token, or the tunnel's address changed. Keep `APPDYNO_HTTP_TOKEN`, use a named tunnel                                                                  |

## What this was tried on

On macOS with a temporary home folder, with appdyno 1.6.1 installed from npm, the clients installed from npm beside it and signed in to nothing, and every device shut out by `--allow-devices`, on 2026-12-25:

| tried                                                                             | result                                                                                                      |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `appdyno install` for every client in the list                                    | each file written, and again: all "already right"                                                           |
| Claude Code 2.1.358, stdio and HTTP, by `claude mcp list`                         | connected both ways; a wrong token refused with 401, and a second client with 409                           |
| Gemini CLI 0.74.1, opencode 1.19.6, by their own `mcp list`                       | connected, Gemini CLI once its folder was trusted                                                           |
| Codex CLI 0.180.0, by `codex mcp list` and its app server                         | read its file and listed appdyno; the app server's `mcpServerStatus/list` connected and listed the 28 tools |
| Cline CLI 3.0.77, by `cline config --json`                                        | read its file and listed appdyno; not connected, as it starts no session before a sign-in                   |
| MCP Inspector 2.20.0's command line, stdio and HTTP with the token in the address | listed the 28 tools both ways, and called `list_devices` over HTTP                                          |

A new install read its first screen 1.5 s after its server started on an iPhone 17 Pro simulator (iOS 27.2), and the next in 29 ms; 834 ms after on an API 37 emulator, and the next in 32 ms.

No model was called in any of these. Claude Code, Gemini CLI and opencode were asked by their own `mcp list`, which says Connected and gives no count of tools. Codex CLI's app server, which its help calls experimental, was asked over its own JSON-RPC by a script, with no account; this was not tried on 2026-11-04, when Codex CLI 0.166.0 read its file and was taken no further. A session of Codex or of Cline needs a sign-in, and none was started.

What each client calls itself in `clientInfo`, which is how AI Clients knows it has called, was read from the HTTP server's own log of each client's request on 2026-12-07: Claude Code 2.1.333 says `claude-code`, opencode 1.19.6 `opencode`, Codex CLI 0.174.0 `codex-mcp-client` and MCP Inspector 2.18.0's command line `inspector-cli`. Gemini CLI 0.72.0's `mcp list` says `mcp-test-client`, the name of that check, and what a session of it says has not been seen here. For every other client the pattern in `packages/cli/src/clients.ts` comes from what it is known to send, and has not been seen here. If one is wrong, that client shows as a row of its own under the name it gave, and is never called Connected in another's place.

Claude Code 2.1.319 shows a tool's structured answer whole, with its images, and a refusal's code and hint. This was read from its headless stream (`claude -p`) on 2026-11-08 and 2026-11-09, on an iPhone 17 Pro simulator with iOS 27.2 and an API 34 emulator.

Not tried, as each needs an account, a licence or a window: the ChatGPT app and web, Claude Desktop and Claude on the web, Secure MCP Tunnel, any public tunnel, a session of Codex or Cline, a connection from Cursor, VS Code, Devin Desktop, Antigravity and Zed. Their steps here are from their own documentation. `scripts/check-mcpb.mjs` unpacks the desktop extension and runs its server over stdio as its manifest says, with the form empty and filled in; opening the file in the app, its form and a first call from it were not tried. A free Apple ID's signing has not been tried either.
