# Updating appdyno: the app, the command line and your clients

[Türkçe](updating.tr.md)

See which version you have, what is new, and move to it.

```sh
appdyno update --check     # what is installed, what is latest, what would happen; changes nothing
appdyno update             # verifies the latest release, then upgrades to it
```

Then restart your client: a running MCP server keeps the old code until its client starts it again. The Android agent and the iOS runner replace themselves at the next connection.

The Mac app updates itself: Check for Updates, in the Appdyno menu.

Moving to a new minor version may need a change in your flows or CI: [1.8](upgrade-1.8.md), [1.5](upgrade-1.5.md), [1.4](upgrade-1.4.md), [1.3](upgrade-1.3.md).

## What it does, by how you installed

| installed with          | `appdyno update`                                                          |
| ----------------------- | ------------------------------------------------------------------------- |
| `npm install -g`        | upgrades with npm, in the same prefix, from the copy it verified          |
| `pnpm add -g`           | upgrades with pnpm, to that exact version                                 |
| the Mac app             | replaces the app                                                          |
| another package manager | refuses: upgrade with that manager                                        |
| a one-off `npx`         | refuses: see [A client that runs npx](#a-client-that-runs-npx)            |
| a source checkout       | refuses: `git pull`, then `pnpm install && pnpm build`                    |
| anything else           | refuses: upgrade with what installed it, or install with `npm install -g` |

`appdyno doctor` shows which of these you have, with the version and the folder. A failed install leaves the old version working. `update` never moves to an older version or a prerelease.

## A client that runs npx

`npx -y appdyno mcp` asks npm at each start and moves to the latest release by itself, unverified. To decide yourself when it changes:

```sh
npm install -g appdyno
```

npx then runs that install, and only `appdyno update` changes it.

## What is verified

Nothing on your Mac changes before the check, and no flag skips it.

- npm: the exact version goes into a temporary folder with none of its scripts run, and `npm audit signatures` checks it there. npm must have verified a provenance attestation for that release itself, which says it was built from appdyno's own repository.
- The Mac app: it downloads only what a small file signed with appdyno's update key names. It checks the disk image's hash and size, the code signature, the signer and the version, and only then swaps the two copies.

If any of this fails, your version stays, and the answer says why.

`npm audit signatures` needs npm 11.12 or newer, also where pnpm installed appdyno. Node 22 comes with an older one: run `npm install -g npm@latest` first.

With pnpm, the version and npm's own registry (`npm config get registry`) are what it is told, so a mirror in pnpm's settings is not asked. pnpm downloads the release again itself.

## What looks for an update

The command line and the MCP server never look by themselves, as a look is a network call. The Mac app looks when it opens and then once a day. It reads only the signed file, and sends nothing of yours. It cannot update a copy that runs from its disk image, and a build made with no update key refuses to update.
