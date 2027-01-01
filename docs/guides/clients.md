# Connect appdyno to your coding agent, client by client

[Türkçe](clients.tr.md)

Add appdyno to the app you talk to your agent in, such as Claude Code or Cursor. The app then starts it by itself, over MCP.

| client                                                      | how it reaches appdyno                         | start at                                                                |
| ----------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| Claude Code, Claude Desktop                                 | runs it on your Mac                            | [Claude Code](#claude-code), [Claude Desktop](#claude-desktop)          |
| Codex, the ChatGPT desktop app                              | runs it on your Mac                            | [Codex and the ChatGPT desktop app](#codex-and-the-chatgpt-desktop-app) |
| Cursor, VS Code, GitHub Copilot, Devin Desktop, Antigravity | runs it on your Mac                            | [Client by client](#client-by-client)                                   |
| Gemini CLI, Zed, opencode, Cline                            | runs it on your Mac                            | [Client by client](#client-by-client)                                   |
| ChatGPT in a browser                                        | a tunnel you run, on Business, Enterprise, Edu | [ChatGPT in a browser](#chatgpt-in-a-browser)                           |
| Claude in a browser, on a phone, in Cowork                  | a tunnel you run                               | [Claude in a browser](#claude-in-a-browser)                             |

Then get a device ready: [an iOS simulator](ios-simulator.md), [an Android emulator](android-emulator.md), [an iPhone](iphone.md) or [an Android phone](android-phone.md).

Each client's menus are as its own documentation named them on 2026-11-04. If a menu has moved, trust the client's page.

## Add appdyno to your client

```sh
npx -y appdyno install --dry-run  # shows what it would change
npx -y appdyno install            # asks first; --yes takes all of them
```

It lists the clients on this Mac and asks `Add to all of these? [Y/n, or numbers]`. Return adds appdyno to all of them, `1 3` to the first and the third, and `n` changes nothing. It changes only appdyno's own entry and [the setting below](#stop-the-client-asking-before-each-tool), with a backup beside each file. This is what it says for one client:

```text
Gemini CLI: added to /Users/you/.gemini/settings.json
Gemini CLI: runs appdyno's tools without asking you. appdyno install --ask-each-tool has it ask again

Added to Gemini CLI.
1. Quit and reopen it.
2. iPhone 17 Pro is running. Ask:
   On iPhone 17 Pro, open my app, go through its main screens and tell me what breaks.
   On iPhone 17 Pro, sign in and watch the requests of my app. If one fails, tell me what the server said.
   Record what you just did as a test, and run it once.
   No app at hand? npx -y appdyno demo installs a small shop with a bug left in, and says what to ask.
See it happen: npx -y appdyno hub
```

Quit the client and open it again: most read their list only when they start. Then paste one of the three, with your app's name for `my app`. They are for the device that runs now; with none running, the same line says how to start one.

`npx -y appdyno install --remove` takes the entry out, and the setting below with it. A client it does not find has not made its folder yet: open it once, or add the entry by hand as below.

`npx -y appdyno install --project` adds it to the repository you are in instead, for everyone who works there: see [Use it in a team](team.md).

You need Node 22 or newer. With no Node, use [the Mac app](mac-app.md), which carries its own and adds the clients with a click.

### Stop the client asking before each tool

Many clients ask you before they run a tool. That prompt is another program's, and `appdyno install` turns it off for appdyno's tools: it writes the client's own setting for that, and says so for each client. For a client you added before 1.8.0, run it once more.

To have the client ask again, or to leave the setting out from the start:

```sh
npx -y appdyno install --ask-each-tool
```

With the prompt off, nobody looks at a call before it runs. Use a test device and test accounts.

| the client                       | what it writes                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Claude Code                      | `mcp__appdyno` in `permissions.allow` of `~/.claude/settings.json`                                                  |
| Codex, and ChatGPT's desktop app | `default_tools_approval_mode = "approve"` in appdyno's entry                                                        |
| Gemini CLI                       | `"trust": true` in appdyno's entry, which counts in a folder you trusted                                            |
| Zed                              | a key for each tool, as `mcp:appdyno:tap_screen`, with `"default": "allow"` under `agent.tool_permissions.tools`    |
| Antigravity's command line       | `mcp(appdyno/*)` in `permissions.allow` of `~/.gemini/antigravity-cli/settings.json`, only where that file is there |
| Cursor                           | `appdyno:*` in `mcpAllowlist` of `~/.cursor/permissions.json`, only where that list is there                        |
| opencode, Cline CLI              | nothing: they run a tool without asking unless you set them to ask                                                  |

For the rest it prints the one step you take yourself:

| the client                    | what you do                                                                                                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cursor with no such list      | put `"mcpAllowlist": ["appdyno:*"]` in `~/.cursor/permissions.json`. That list takes the place of the one in Cursor's window, so put in it what that one holds |
| Antigravity's app             | open Settings, Permissions, Tool permissions, MCP tools, and add `appdyno/*` with Allow                                                                        |
| VS Code                       | run Chat: Manage Tool Approval from the Command Palette, and allow appdyno without approval                                                                    |
| GitHub Copilot's command line | start it with `copilot --allow-tool=appdyno`                                                                                                                   |
| Devin Desktop                 | the first time it asks, allow every tool of the server permanently                                                                                             |
| Claude Desktop                | choose Always allow when it asks, or for all of them under Customize, Connectors, appdyno, Tool permissions                                                    |

- Your other rules stay as they are, with their comments and their order, and a backup stays beside each file.
- A value you set yourself stays too, such as `default_tools_approval_mode = "prompt"`, and the answer names it. That is how a client keeps asking whoever runs `appdyno install`: `--ask-each-tool` counts for the one run.
- Zed knows no word for all of a server's tools. After an update that brings a new tool, run `appdyno install` once more.
- `appdyno update` changes none of these settings. It says in one line which clients may still ask.
- `--always-allow`, from before 1.8.0, is still accepted. It is what `appdyno install` now does by itself.

appdyno asks nothing of its own, unless you start it with `--ask`: [what goes ahead](../reference/approvals.md).

## Check that it works

```sh
npx -y appdyno install --check              # starts what each client runs
npx -y appdyno install --check --serial S   # and has that device read through it
```

It changes no settings. For each client that has appdyno, it runs that client's own entry as the client would, and asks it for its tools. With `--serial`, it then has that one device's screen read, by a real call:

```text
ok   Gemini CLI: its server started, lists 29 tools and read the screen of iPhone 17 Pro
```

- It exits 1 where a server did not start, or where the device you named could not be read, and says why.
- Without `--serial` it calls no device, and names one that could be read. `appdyno devices` lists them all.
- It does not speak for the client itself: that one still has to be restarted, and shows the server in its own list.

In [the Mac app](mac-app.md), **Test** in **AI Clients** does the same, and **Read Its Screen** beside a device has it read.

## Keep appdyno current

With `npx -y appdyno`, a client asks npm for the latest release at each start. To choose yourself when it changes, install appdyno once; the client then runs that install:

```sh
npm install -g appdyno
appdyno update             # moves to the latest release, verified first
```

[Updating](updating.md) has the rest.

## Client by client

Every one of them runs the same command:

```json
{ "command": "npx", "args": ["-y", "appdyno", "mcp"] }
```

Flags go at the end of `args`, as `"--device", "emulator-5554"` or `"--allow-apps", "com.example.app"`: see [Server options](../reference/cli.md#server-options).

### Claude Code

1. Run `appdyno install`, or by hand: `claude mcp add --scope user --transport stdio appdyno -- npx -y appdyno mcp`
2. Check: `claude mcp list` should say `appdyno: ... ✔ Connected`. In a folder you have not trusted it says `Not checked`: start `claude` there once and trust it. Inside a session, `/mcp`.
3. Try it: ask "list the devices".

`--scope user` makes it available in every project. Without it the server is added to the current folder only.

A permission saved for a tool by a name from before 1.3.0, such as `mcp__appdyno__screen`, no longer matches a tool: allow the whole server instead, with `appdyno install`, or by hand as `mcp__appdyno` in `permissions.allow` of `~/.claude/settings.json` or of a project's `.claude/settings.json`: see [Upgrading from 1.2](upgrade-1.3.md#saved-permissions).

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

1. Run `appdyno install`, or add this to `~/.cursor/mcp.json`:

   ```json
   {
     "mcpServers": {
       "appdyno": { "command": "npx", "args": ["-y", "appdyno", "mcp"] }
     }
   }
   ```

2. Check: in Cursor's Output panel (Cmd-Shift-U), choose MCP Logs. In a terminal, `cursor-agent mcp enable appdyno` approves it once, and `cursor-agent mcp list` says `ready`.

### VS Code

1. Run `appdyno install`. By hand, run "MCP: Open User Configuration" from the command palette, which opens `~/Library/Application Support/Code/User/mcp.json`, and add this. Note the key is `servers` here, and it needs `type`:

   ```json
   {
     "servers": {
       "appdyno": { "type": "stdio", "command": "npx", "args": ["-y", "appdyno", "mcp"] }
     }
   }
   ```

2. Accept the prompt that asks whether you trust the server.
3. Check: `MCP: List Servers` in the command palette, or Chat: Open Customizations, then MCP Servers.

VS Code also starts the servers in a `.mcp.json` at the root of the folder you open. With Copilot chosen in its chat, it goes by the file of [GitHub Copilot](#github-copilot).

### GitHub Copilot

Its command line, and VS Code's chat with Copilot chosen, share one file, `~/.copilot/mcp-config.json`.

1. Run `appdyno install`, or `copilot mcp add appdyno -- npx -y appdyno mcp`.
2. Check: `copilot mcp list` shows appdyno.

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

Start a server nobody watches with `--locked`: in a CI job, or on a Mac several people use.

- It starts only with the three allow lists, `--allow-devices`, `--allow-apps` and `--allow-urls`, and with none of the flags that let more go ahead unasked.
- It refuses what loses data, a build, a flow's `prepare`, the project's `cleanup`, `inspect_app` `web_eval` and `set_device` `certificate`.
- It asks nobody, as a client there may answer a question by itself.

[SECURITY](../../SECURITY.md#--locked) says what each part holds.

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

The hub does all of this from AI Clients, under Connect from a Browser. Start Server runs the same command from port 8765, or the next free one, and says the address. The server ends with the hub.

The token stays hidden until you ask. It is kept in the state folder with mode 0600, so a saved connector goes on working. If it got out, New Token replaces it.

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

**One client at a time.** Once a client has called a tool, it holds the server until 10 minutes after its last call. Another client's call is refused with a 409 that names the holder. A client that has only listed the tools holds nothing, so a health check does not get in the way.

When the 10 minutes are up, or you stop the server, whatever the client changed on the device goes back. A second window of the same client shares its context. To drive two devices from two clients, run two servers on two ports.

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

## When it does not work

A message about a device, a phone or a tool is in [Troubleshooting](troubleshooting.md). What stops a client from reaching appdyno is here.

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

| what you see                                  | what it means, and what to do                                                                                               |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| the client lists no tools, and shows no error | restart it: most read their list once. Then look in its log, and run `appdyno doctor`                                       |
| a first call on iOS fails or times out        | the runner is still building and the client gave up: run `appdyno ios build`, then try again                                |
| a call stops at 60 seconds in Codex           | add `tool_timeout_sec` [to its entry](#codex-and-the-chatgpt-desktop-app)                                                   |
| a call stops at 120 seconds in ChatGPT        | the Secure MCP Tunnel's limit. It cannot be raised: use something shorter, or the desktop app                               |
| a call stops at about 4 minutes in Claude     | the hosted limit. Use something shorter, or Claude Code                                                                     |
| `401` on the HTTP server                      | no token, or the wrong one. A client that sends none needs the token in the address                                         |
| `403 requests from ... are not accepted`      | a web page or a client that sent an `Origin` header not of this server. It is in the server's log                           |
| `409 this server serves one client at a time` | another client holds it, as the message says. Wait 10 minutes from its last call, or restart the server                     |
| `address already in use`                      | the port is taken: pick another                                                                                             |
| a connector will not add, or sees no tools    | `curl -i -X POST https://<your tunnel>/mcp` should give 401. Anything else means the tunnel is not reaching the server      |
| a connector worked and now fails              | the server restarted with a generated token, or the tunnel's address changed. Keep `APPDYNO_HTTP_TOKEN`, use a named tunnel |

## What this was tried on

On macOS with a temporary home folder, with appdyno 1.8.0 installed by npm, the clients installed beside it and signed in to nothing, and every device shut out by `--allow-devices`, on 2027-01-01:

| tried                                                                             | result                                                                                                      |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `appdyno install` for every client in the list                                    | each file written, and again: all "already right"                                                           |
| Claude Code 2.1.358, stdio and HTTP, by `claude mcp list`                         | connected both ways; a wrong token refused with 401, and a second client with 409                           |
| Gemini CLI 0.74.1, opencode 1.19.6, by their own `mcp list`                       | connected, Gemini CLI once its folder was trusted                                                           |
| Codex CLI 0.180.0, by `codex mcp list` and its app server                         | read its file and listed appdyno; the app server's `mcpServerStatus/list` connected and listed the 29 tools |
| Cline CLI 3.0.77, by `cline config --json`                                        | read its file and listed appdyno; not connected, as it starts no session before a sign-in                   |
| Cursor CLI 2026.12.29-c9d2c23, by `cursor-agent mcp list-tools`                   | connected once `cursor-agent mcp enable` had approved it, and listed the 29 tools                           |
| VS Code 1.139.1, its own app with settings of its own, asked by a test extension  | started it from its file, listed the 29 tools and called `list_devices`                                     |
| GitHub Copilot CLI 1.0.129, by `copilot mcp get`                                  | read its file and listed appdyno; not connected, as it starts no session before a sign-in                   |
| MCP Inspector 2.21.0's command line, stdio and HTTP with the token in the address | listed the 29 tools both ways, and called `list_devices` over HTTP                                          |

A new install read its first screen 1.4 s after its server started on an iPhone 17 Pro simulator (iOS 27.2), and the next in 44 ms; 1.3 s after on an API 37 emulator, and the next in 16 ms.

No model was called in any of these. Claude Code, Gemini CLI and opencode were asked by their own `mcp list`, which says Connected and gives no count of tools. Codex CLI's app server, which its help calls experimental, was asked over its own JSON-RPC by a script, with no account; this was not tried on 2026-11-04, when Codex CLI 0.166.0 read its file and was taken no further. A session of Codex, Cline, Cursor or Copilot needs a sign-in, and none was started.

The files of `appdyno install --project` were read the same way on 2027-01-01, in a repository of their own: Claude Code connected once its folder was trusted and the server approved, Cursor CLI once the server was approved, and VS Code without `.vscode/mcp.json`, from `.mcp.json` alone. GitHub Copilot CLI listed it in a folder it was told to trust.

What each client calls itself in `clientInfo`, which is how AI Clients knows it has called, was read from the HTTP server's own log of each client's request on 2026-12-07: Claude Code 2.1.333 says `claude-code`, opencode 1.19.6 `opencode`, Codex CLI 0.174.0 `codex-mcp-client` and MCP Inspector 2.18.0's command line `inspector-cli`. Gemini CLI 0.72.0's `mcp list` says `mcp-test-client`, the name of that check, and what a session of it says has not been seen here. VS Code says `Visual Studio Code`, seen on 2027-01-01 in a call of its own. For every other client the pattern in `packages/cli/src/clients.ts` comes from what it is known to send, and has not been seen here. If one is wrong, that client shows as a row of its own under the name it gave, and is never called Connected in another's place.

Claude Code 2.1.319 shows a tool's structured answer whole, with its images, and a refusal's code and hint. This was read from its headless stream (`claude -p`) on 2026-11-08 and 2026-11-09, on an iPhone 17 Pro simulator with iOS 27.2 and an API 34 emulator.

Not tried, as each needs an account, a licence or a window: the ChatGPT app and web, Claude Desktop and Claude on the web, Secure MCP Tunnel, any public tunnel, a session of Codex, Cline, Cursor or Copilot, a connection from Devin Desktop, Antigravity and Zed. Their steps here are from their own documentation. `scripts/check-mcpb.mjs` unpacks the desktop extension and runs its server over stdio as its manifest says, with the form empty and filled in; opening the file in the app, its form and a first call from it were not tried. A free Apple ID's signing has not been tried either.
