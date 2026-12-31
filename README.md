<p align="center">
  <img src="assets/avatar.png" width="104" alt="Vampire Gang pixel bat">
</p>
<h1 align="center">Vampire Gang</h1>
<p align="center">
  Vampire Slayer XP roles for the <strong>Vampire Addicted</strong> Discord server.<br>
  Link a Minecraft account once, then run <code>/update</code> after a hunt.
</p>
<p align="center">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-ES_modules-efcf49"> <img alt="Discord" src="https://img.shields.io/badge/Discord-Interactions-5865f2"> <img alt="Cloudflare" src="https://img.shields.io/badge/Cloudflare-Workers-f6821f">
</p>
<p align="center">
  <a href="#commands">Commands</a> · <a href="#rank-progress">Rank progress</a> · <a href="#project-layout">Layout</a> · <a href="#setup">Setup</a> · <a href="#testing">Testing</a>
</p>

![Example Discord replies showing 190,000 XP and a promotion to the 250K role](assets/update.png)

## Commands

| Command | What it does | Who sees the reply |
| --- | --- | --- |
| `/verify nick:TimeDeo` | Checks the Discord name linked on Hypixel, sets the server nickname and assigns roles. | Only you |
| `/update` | Refreshes your XP role and shows the gap to the next rank. | Everyone in the channel |
| `/tiers` | Lists all XP thresholds and their Discord roles. | Everyone in the channel |
| `/panel` | Posts the verification instructions. Admins can use it in the verification channel. | Everyone with channel access |

### First time here?

1. In the Hypixel lobby, open **My Profile → Social Media → Discord**. Enter your Discord username without the `@`.
2. Run `/verify` in the verification channel with **your own Minecraft Java username**.
3. Once the names match, the bot gives you `verified` and removes `not verified`. You can join with zero XP.

If the name check succeeds but SkyBlock stats are unavailable, you keep access. Run `/update` later to claim your XP role.

## Rank progress

Only the **active SkyBlock profile** counts. You keep the highest role you qualify for. Switching to a profile with less XP can lower your rank.

The progress bar measures the distance between two ranks. At **190,000 XP**, you are 90,000 XP into the 150,000 XP gap between 100K and 250K. That puts you at **60%**, with **60,000 XP** left.

<details>
<summary>All 10 default ranks</summary>

| Minimum XP | Role |
| ---: | --- |
| 2,400 | Vampire Slayer 5 |
| 10,000 | 10k xp |
| 25,000 | 25k xp |
| 50,000 | 50k xp |
| 100,000 | 100k xp |
| 250,000 | 250k xp |
| 500,000 | 500k xp |
| 750,000 | 750k xp |
| 1,000,000 | Vampire Elite |
| 2,000,000 | Vampire Legend |

</details>

## Project layout

| Path | Responsibility |
| --- | --- |
| [src/index.js](src/index.js) | Discord signature checks, interaction routing and the scheduled job |
| [src/commands](src/commands) | Verification, rank updates, tiers and the welcome panel |
| [src/config/server.js](src/config/server.js) | Discord IDs, server name and XP roles |
| [src/services](src/services) | Discord, Hypixel and Minecraft API requests |
| [src/storage](src/storage) | Per-server Durable Object and concurrent request handling |
| [src/utils](src/utils) | Discord embeds and access checks |
| [scripts/register.js](scripts/register.js) | Guild command registration |
| [tests](tests) | Unit tests and a signed interaction smoke test |

## Setup

This is a single-server bot. A Cloudflare Worker handles signed Discord interactions. A Durable Object stores account links, the last XP result and role assignments. A scheduled job checks Discord membership once a minute. Players trigger Hypixel lookups through `/verify` and `/update`.

### 1. Configure Discord

Create an app in the [Discord Developer Portal](https://discord.com/developers/applications). Enable **Server Members Intent** and install the app with the `bot` and `applications.commands` scopes.

- Grant **View Channels**, **Send Messages**, **Embed Links**, **Manage Roles** and **Manage Nicknames**.
- Place the bot above the roles and members it manages. Keep XP roles cosmetic.
- Hide the verification channel from `@everyone`. Allow `not verified` and the bot to view it. Let newcomers read history, send messages and use application commands.

For another server, edit [src/config/server.js](src/config/server.js). Set the guild, verification channel, access roles, server name and XP thresholds. Keep the thresholds in descending order. Match the guild ID to `GUILD_ID`. After registration, set the new update command ID in the same file and redeploy.

### 2. Install and configure

Use Node.js 22.19+ and npm. From the repository root, run `npm ci`, then copy [.dev.vars.example](.dev.vars.example) to `.dev.vars` and fill in the values.

| Variable | Where to find it |
| --- | --- |
| `APPLICATION_ID` | Discord Developer Portal → General Information → Application ID |
| `DISCORD_PUBLIC_KEY` | Discord Developer Portal → General Information → Public Key |
| `DISCORD_TOKEN` | Discord Developer Portal → Bot → Token |
| `GUILD_ID` | Discord → Developer Mode → Right-click the server → Copy Server ID |
| `HYPIXEL_KEY` | [Hypixel Developer Dashboard](https://developer.hypixel.net/dashboard/) |

Keep `.dev.vars` private. The deploy script uploads its values as Worker secrets. Review the [Hypixel API policy](https://developer.hypixel.net/policies/) before deploying. This project is independent and is not affiliated with or endorsed by Hypixel.

### Hypixel caching

`/verify` and `/update` share a **3-hour cache** in the server’s Durable Object. The bot stores the Minecraft UUID, username and linked Discord name separately from the active profile name and Vampire Slayer XP. Each successful lookup has a fixed expiry. Reads do not extend it. A changed Discord link or new XP can take up to 3 hours to appear. Link Discord before your first verification.

Every command still checks the caller’s Discord username and current roles. Failed API requests are retried on demand. An alarm deletes expired cache entries locally. Only a new user request can refresh Hypixel data. The scheduled membership check contacts Discord only. Account links, role assignments and the last XP value for rank comparisons survive cache expiry.

### 3. Deploy

```sh
npx wrangler login
npm run deploy
```

Paste the Worker HTTPS address into **General Information → Interactions Endpoint URL** in Discord. Save it, then run `npm run register`. Use `/panel` in the verification channel and pin the reply.

## Testing

```sh
npm test          # XP thresholds, verification and Discord replies
npm run smoke     # Signed interactions in a local Worker with mocked APIs
npm run check     # Build without publishing
```

Run `npm run ci` to check ESLint, Prettier, unit tests, signed interactions and the Worker build. GitHub Actions runs the same checks on pushes and pull requests without live credentials. Use `npm run format` to format the JavaScript files.
