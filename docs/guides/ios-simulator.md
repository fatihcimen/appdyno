# Drive an iOS simulator from an AI agent with MCP

[Türkçe](ios-simulator.tr.md)

appdyno is an MCP server that lets an AI agent drive an iOS simulator: it reads the screen as elements, taps, types and swipes, and measures the app. This page sets it up from nothing.

## What you need

- A Mac with Node 22 or newer.
- Xcode, with a simulator of iOS 17 or newer. No account and no signing.
- An MCP client, such as Claude Code or Cursor: [Connecting a client](clients.md) has each one.

## Set it up

1. Add appdyno to your MCP client, and restart the client:

   ```sh
   npx -y appdyno install
   ```

2. Start a simulator in Xcode's Simulator app, or ask your agent to boot one: [Starting a simulator or emulator](../reference/tools.md#starting-a-simulator-or-emulator).
3. Ask your agent:

   > Open my app, go through checkout, and tell me what breaks.

The first action that needs appdyno's helper fetches the one its release built, under 1 MB, from the release's page on GitHub, and uses it only if its sha256 is the one the package carries. Where it cannot, it builds one, which takes a few minutes. `appdyno ios build` does this ahead of time.

## Check it

```sh
appdyno doctor       # what is here, what is missing, and how to fix it
appdyno devices      # what is connected
appdyno read-screen  # what is on the screen
```

## What an agent can do on a simulator

- **See and act.** `read_screen` reads the screen as elements, and `tap_screen`, `type_text` and `swipe_screen` act on one by text, id or ref. Every action answers with the screen once it has settled.
- **Native views.** `read_screen` `views` gives the view tree, headed by the framework that draws it.
- **Push and links.** `send_push` sends an alert by `simctl`, which reaches the app's own code, and `open_link` opens a deep link or a universal link.
- **Conditions.** `set_device` sets dark mode, text size, language and biometrics, and puts each back when the session ends.
- **Network.** `capture_network` lists the app's requests, and mocks, holds or fails one.
- **Performance.** `measure_performance` reads launch time, frames, memory and CPU. A simulator's numbers are this Mac's: they compare one run with the next, and do not say how fast a phone is.
- **Flows.** `run_flow` saves what the agent did and runs it again with no model: [Flows](flows.md).

## What a simulator cannot do

A simulator has the Mac's network, so airplane mode, Wi-Fi and mobile data are refused, as are a slow network, an incoming call and a battery level. Each is refused with the reason, and [What each platform can do](../reference/tools.md#what-each-platform-can-do) has the whole table.

## Next

- [A real iPhone](iphone.md), for what only a phone shows.
- [Measuring performance](performance.md), from a first number to a gate in CI.
- [Tools](../reference/tools.md), for every tool and its inputs.
