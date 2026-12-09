<!--
  README in the Okami 2026 look. The pictures in docs/readme/parts/ are rendered from the brand kit:
  branding/github/lunaecho.html → node tools/export/github-lunaecho.mjs (in the ProjectSO27 kit)
-->
<div align="center">

<img src="docs/readme/parts/header.png" alt="LunaEcho: your server, under the stars. One bot for moderation, welcomes, levels, tickets, music, voice rooms and more." width="100%">

<br>

<a href="https://lunaecho.shadowokami.com"><img src="docs/readme/parts/pill-dashboard.png" alt="Dashboard: lunaecho.shadowokami.com" height="38"></a>
<a href="https://shadowokami.com/LunaEcho"><img src="docs/readme/parts/pill-about.png" alt="About LunaEcho on shadowokami.com" height="38"></a>
<a href="#self-hosting"><img src="docs/readme/parts/pill-selfhost.png" alt="Self-host with Docker Compose" height="38"></a>
<a href="https://ko-fi.com/W7W31TOGEY"><img src="docs/readme/parts/pill-kofi.png" alt="Support me on Ko-fi" height="38"></a>

<br><br>

<img src="https://img.shields.io/badge/license-AGPL--3.0-ff9ad0?labelColor=15121a" alt="License: AGPL-3.0">
<img src="https://img.shields.io/badge/node-24%2B-b9a2ff?labelColor=15121a" alt="Node.js 24 or newer">
<img src="https://img.shields.io/badge/discord.js-14-86d0ff?labelColor=15121a" alt="discord.js 14">
<img src="https://img.shields.io/badge/postgresql-15%2B-b9a2ff?labelColor=15121a" alt="PostgreSQL 15 or newer">

</div>

<br>

<img src="docs/readme/parts/head-about.png" alt="What it is" width="100%">

LunaEcho is a modular Discord bot for communities. A server turns on only the modules it needs and
sets each one up on a web dashboard with a Discord login. Changes reach the bot within seconds, and
members use LunaEcho through a few slash commands and buttons on the panels it posts.

The same code runs three ways: as the shared **Cloud** bot, as your own managed **Custom** bot, or
**self-hosted** on your own machine.

<br>

<img src="docs/readme/parts/head-modules.png" alt="Modules" width="100%">

<img src="docs/readme/parts/modules.png" alt="Modules. Keep it safe: Moderation, AutoMod, Logs, Verification. Bring people in: Welcome cards, Role menus, Tickets, Birthdays. Keep it lively: Levels, Voice rooms, Starboard, Reminders, and on Custom and self-hosted Music and Giveaways. Automate, on Custom and self-hosted: Automation rules, YouTube and Twitch alerts, Ticket transcripts." width="100%">

<details>
<summary><b>What each module does</b></summary>
<br>

| Module                   | What it does                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| **Moderation & Safety**  | Warnings, timeouts, kicks, bans and purges with a case history; AutoMod with four profiles and a banned-word filter |
| **Logs**                 | Messages, members, server changes, voice and moderation cases, each to its own channel                              |
| **Welcome & Onboarding** | Welcome and goodbye messages with designed welcome cards, a welcome DM, autoroles and a verification button         |
| **Roles**                | Self-assignable role menus with buttons or a drop-down                                                              |
| **Support & Tickets**    | Private ticket threads with claim and close, and a transcript posted as a text file                                 |
| **Levels & Rewards**     | Message and voice XP, role rewards, `/rank` and a leaderboard                                                       |
| **Voice Rooms**          | Join-to-create lobbies; owners rename, limit, lock, hide and hand over their room from a panel                      |
| **Starboard**            | Messages that collect enough ⭐ are reposted to a highlights channel                                                |
| **Birthdays**            | Members save day and month; announced in the server's time zone, with a role for the day                            |
| **Utilities**            | `/remind` and `/info`                                                                                               |
| **Music**                | Playback from YouTube and more through a Lavalink node, with a queue, loop, shuffle and a DJ role                   |
| **Giveaways**            | Timed giveaways with a join button, an optional required role and rerolls                                           |
| **Automation**           | Rules with keyword, join or schedule triggers, conditions and actions                                               |
| **Social Notifications** | New YouTube videos and Twitch streams posted to a channel                                                           |

Custom and self-hosted servers also keep full ticket transcripts to search and reread on the
dashboard. Only Moderation & Safety and Logs are on by default.

</details>

<br>

<img src="docs/readme/parts/head-plans.png" alt="Ways to run it" width="100%">

<p align="center">
  <a href="https://lunaecho.shadowokami.com"><img src="docs/readme/parts/card-cloud.png" alt="Cloud: free and managed. Invite the shared LunaEcho bot and set it up on the dashboard." width="49%"></a>
  <a href="https://lunaecho.shadowokami.com"><img src="docs/readme/parts/card-custom.png" alt="Custom: paid and managed. Your own bot with your name, avatar and token, run for you, with music, giveaways and full ticket transcripts." width="49%"></a>
</p>
<p align="center">
  <a href="#self-hosting"><img src="docs/readme/parts/card-selfhosted.png" alt="Self-Hosted: free, on your server. The whole stack with Docker Compose, every module, no limits." width="49%"></a>
  <a href="https://lunaecho.shadowokami.com"><img src="docs/readme/parts/card-dashboard.png" alt="Dashboard: one settings page per module, live previews, changes apply in seconds." width="49%"></a>
</p>

|                                      |         Cloud         |         Custom         |     Self-Hosted      |
| ------------------------------------ | :-------------------: | :--------------------: | :------------------: |
| Hosted by                            |       LunaEcho        |        LunaEcho        |         you          |
| Bot name and avatar                  |      LunaEcho's       |         yours          |        yours         |
| Community modules                    |          all          |          all           |         all          |
| Music, Giveaways, Automation, Social |           –           |           ✓            |          ✓           |
| Stored ticket transcripts            |           –           | newest 2,000 / server  |       no limit       |
| Moderation history                   | 12,000 cases / server | 120,000 cases / server |       no limit       |
| Price                                |         free          |          paid          | free (your hardware) |

Why some modules are not in Cloud, and how the limits are worked out, is in
[docs/tier-policy.md](docs/tier-policy.md).

<br>

<a id="self-hosting"></a>
<img src="docs/readme/parts/head-selfhost.png" alt="Self-hosting" width="100%">

You need Docker, a Discord application with a bot token, and the **Server Members** and **Message
Content** intents switched on in the Discord developer portal.

```sh
git clone https://github.com/ShadowOkami4/LunaEcho.git
cd LunaEcho
cp .env.example .env        # PowerShell: Copy-Item .env.example .env, then fill it in
docker compose up -d        # PostgreSQL, Lavalink for music, and its YouTube helper
npm install
npm run dev                 # the bot
npm run dashboard:start     # the dashboard on http://localhost:3000
```

The bot applies database migrations when it starts. Self-hosted LunaEcho includes every module with
no storage limits. Music needs the Lavalink node from the Compose file; see
[docs/music.md](docs/music.md).

<details>
<summary><b>Permissions the bot's role needs</b></summary>
<br>

| For              | Permissions                                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Moderation       | View Channels, Read Message History, Manage Messages, Moderate Members, Kick Members, Ban Members; its role above the members it acts on           |
| Voice rooms      | Manage Channels, Manage Permissions, Move Members, Connect in the lobby's category. Owners get Priority Speaker and Video only if the bot has them |
| Birthdays, roles | Manage Roles, with its role above the roles it gives                                                                                               |
| Music            | View Channel, Connect and Speak in the voice channel                                                                                               |

</details>

<details>
<summary><b>Slash commands</b></summary>
<br>

LunaEcho keeps slash commands to six: `/info`, `/moderate`, `/music`, `/rank`, `/remind` and
`/room`. Everything else is set up on the dashboard or used through buttons on posted panels.
Deploying commands is separate from starting the bot, so a restart never overwrites them:

```sh
npm run commands:deploy              # to DISCORD_DEVELOPMENT_GUILD_ID, updates immediately
npm run commands:deploy -- --global  # replaces the global command set
```

</details>

<br>

<img src="docs/readme/parts/head-develop.png" alt="Development" width="100%">

```text
apps/
  bot/            the Discord bot: Discord adapters, commands, modules, stress tests
  dashboard/      the Next.js dashboard
  orchestrator/   starts and stops Custom bots (managed hosting)
packages/
  core/           module catalog, runtime modes, plans and entitlements, logging, caches
  db/             PostgreSQL schema, generated migrations, connection, test database
  modules/        module logic and storage without Discord, shared by bot and dashboard
lavalink/         configuration for the Lavalink audio node
deploy/           Docker Compose files for Cloud and Custom hosting
docs/             specification, architecture, limits, testing, music, dashboard, deployment
```

Requirements: Node.js 24 or newer, and PostgreSQL 15 or newer (the Compose file starts one).

```sh
npm run check        # formatting, lint, type checks, every test, and every build
npm run db:generate  # after editing packages/db/src/schema.ts: a new migration to commit with it
```

Tests need no database server: repository tests run the real migrations and SQL against an
in-process PostgreSQL. With `DISCORD_DEVELOPMENT_GUILD_ID` set, `npm run smoke:discord` posts one
marked panel to the development server to check the live connection and permissions.

<br>

<img src="docs/readme/parts/head-docs.png" alt="Documentation" width="100%">

| Document                                                  | About                                                          |
| --------------------------------------------------------- | -------------------------------------------------------------- |
| [architecture.md](docs/architecture.md)                   | How the packages fit together, modules, plans and entitlements |
| [product-spec.md](docs/product-spec.md)                   | The modules and what each one covers                           |
| [tier-policy.md](docs/tier-policy.md)                     | What Cloud, Custom and Self-Hosted include, and the limits     |
| [dashboard.md](docs/dashboard.md)                         | Dashboard setup, pages and security                            |
| [music.md](docs/music.md)                                 | Running Lavalink and keeping YouTube working                   |
| [deployment.md](docs/deployment.md)                       | How Cloud and Custom are deployed                              |
| [testing.md](docs/testing.md)                             | Unit, stress, soak and live load tests                         |
| [resource-measurements.md](docs/resource-measurements.md) | Memory and CPU measurements                                    |

<br>

<img src="docs/readme/parts/head-made.png" alt="How it's made" width="100%">

> [!NOTE]
> **On AI-assisted development.** LunaEcho is written with AI coding assistants. I decide what it
> does, review the changes, and run it on my own servers. Every change has to pass formatting,
> lint, type checks and the full test suite before it ships.

Memory stays bounded: the discord.js message cache is off and every cache has a size limit, which
cut a busy test server from 23.6 MB to 0.13 MB ([measurements](docs/resource-measurements.md)). Logs
never contain tokens, connection strings, message content or matched banned words.

<br>

<img src="docs/readme/parts/head-license.png" alt="License" width="100%">

LunaEcho is licensed under the [GNU Affero General Public License v3.0](LICENSE). Anyone may run,
modify and host it; whoever offers a modified version as a network service must publish those
changes under the same license.

Code contributions are not accepted yet, because a contributor agreement has to be in place first.
Bug reports and ideas are welcome in the issues. Never put a Discord token, database password or
other secret in an issue or a commit.

<br>

<img src="docs/readme/parts/footer.png" alt="Your server. Under the stars. lunaecho.shadowokami.com" width="100%">
