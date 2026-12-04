# Lanternfall

A settle-and-trade board game for 2 to 4 players in the browser. Light Lanterns across a dark archipelago, lay Causeways between them, trade with the other players and the bank, and keep the Fog off your tiles. The first to reach 10 Glow on their own turn wins.

You can play against bots, with friends passing one screen, or online with friends on their own devices, with bots filling any empty seats.

**Status: playable, first release (v0.1, December 2026).** The full base rules work, along with bots, hot-seat play and online rooms. Scripted tests and an AI browser play-test have played it; real groups of people and real phones haven't yet.

**Play it:** https://lanternfall-seven.vercel.app

Online rooms use a free server that sleeps when nobody is playing. The first connection can take up to a minute, and the game says so while it waits. Bot and hot-seat games need no server and work offline once installed.

![A game in progress against three bots: glowing Lanterns and Causeways on a dark hex island, the Fog sitting on one tile, players and build costs on the right](docs/game.png)

| Menu | Phone |
|---|---|
| ![The start menu with seat setup](docs/menu.png) | <img src="docs/phone.png" alt="The board at phone width" width="260"> |

## How to play

| Thing | What it is |
|---|---|
| **Driftwood, Kilnstone, Mothsilk, Glowgrain, Starsilver** | The five resources, from Driftwood Shores, Kiln Cliffs, Moth Meadows, Glowgrain Terraces and Starsilver Peaks. The Ashflat produces nothing. |
| **Lantern** (Driftwood + Kilnstone + Mothsilk + Glowgrain) | 1 Glow. Goes on a corner joined to your Causeway, with no other light on a neighbouring corner. |
| **Beacon** (2 Glowgrain + 3 Starsilver) | Upgrades your Lantern to 2 Glow, and it collects double. |
| **Causeway** (Driftwood + Kilnstone) | A road along an edge, extending your network. |
| **Omen** (Mothsilk + Glowgrain + Starsilver) | A random card: Warden (move the Fog and steal), Lamplighter (+1 hidden Glow), Causeway Crew (2 free Causeways), Windfall (take 2 resources), Tithe (everyone hands you all of one resource). One per turn, never on the turn you drew it. |
| **The Fog** | On a roll of 7, anyone holding more than 7 cards drops half, then the roller moves the Fog. Its tile stops producing, and the roller steals a card from someone with a light there. |
| **Ferries** | Coastal harbours. Trade 3 of a kind for 1, or 2 of the named resource for 1. The bank's normal rate is 4:1. |
| **Longest Causeway / Night Watch** | +2 Glow each: an unbroken road of 5 or more, and 3 or more Wardens played. To take one from its holder you must strictly beat them. An enemy Lantern can cut a road. |

Setup is a snake draft: each player places a Lantern and a Causeway, then everyone does it again in reverse order. Your second Lantern pays one card from each tile it touches. Each turn you roll two dice, every tile with that number pays its neighbours, and then you build, trade and end your turn. The **Rules** button in the game has the same summary.

Several humans can share one screen. Between turns a "Pass to …" screen keeps hands hidden, and it also comes up when another player must drop cards or answer a trade.

## Bots

- **Normal** scores corners by pips, resource variety and ferries, and plans Causeways toward the best open corner with a shortest-path search. It builds Beacons first, then Lanterns, roads and Omens, and trades with the bank toward whatever it is closest to affording. It offers one swap to the other players at most once a turn, when it is one or two cards short, and accepts a trade only when it gives away spare cards for something it needs. It refuses to trade with anyone on 8 or more Glow. It puts the Fog on the leader's best tile and plays Wardens to defend its own tiles or chase the Night Watch.
- **Easy** picks among its top three corners at random, never offers trades and accepts trades at random.

`npm run sim -- 40` plays all-bot games. Measured on 2026-12-03 with seats 0-1 Normal and seats 2-3 Easy: Normal won 29 of 40, games averaged 72 turns (about 18 rounds), and there were 0 illegal moves.

## Online

The host creates a room, chooses 2 to 4 seats and the bot level, and shares a five-letter code. Bots fill empty seats when the game starts. Every action is checked by the server, which runs the same rules engine as the browser, and each player is sent only their own cards: other hands arrive as counts, and the Omen deck order and dice seed are hidden. A dropped player has 45 seconds to come back before a bot takes the seat, and they can reclaim it afterwards. A player who stalls for 2 minutes has one move made for them.

Server: `server/server.ts` (Socket.IO), deployed as a free Render web service at https://lanternfall-server-rncg.onrender.com (`render.yaml`, health check at `/health`).

## Running it locally

```bash
npm install
npm run dev               # http://127.0.0.1:4310 (bots and hot-seat)
npm run dev:multiplayer   # also starts the room server on :4311
npm test                  # rules, board, bots and server tests
npm run build             # production build in dist/
BASE_PATH=/play/lanternfall/ npm run build   # build for hosting under a sub-path
```

The build uses relative paths by default, so it also works from a sub-folder. The manifest and service worker are relative too, so an install from `/play/lanternfall/` is scoped to that folder.

## Verification

- **Rules tests** (`tests/rules.test.ts`, `tests/board.test.ts`) cover the board geometry (19 tiles, 54 corners, 72 edges), deals with no touching 6/8, ferries that never share a corner, and the snake setup with its second-Lantern payout. Production tests check 1 per Lantern and 2 per Beacon, that the Fog blocks its tile, and the bank-shortage rule (two claimants get nothing, one claimant gets what's left). Building tests cover costs, the distance rule, connection, a road blocked by an enemy light, Beacon upgrades and piece limits. Fog tests check discards on a 7, legal moves, steal targets and a Warden played before the roll. There are also tests for Omen timing and effects, the Night Watch, Longest Causeway (needing 5, ties, being cut), bank and ferry rates, player trades, winning, and resource conservation over a long game.
- **Bot tests** (`tests/bots.test.ts`) play 20 full games with 2, 3 and 4 players at both levels and check that they finish with no illegal moves and in a reasonable number of turns.
- **Server tests** (`tests/server.test.ts`) create and join a room, check that only the host can start, that a seat can't act for another seat, and that bots fill seats. They also check that other hands are hidden and the RNG state is not sent, and that a seat resumes with its token and is refused with a wrong one.
- **Checked by hand in a browser:** setup, rolling, production flashes, building, the Warden, moving the Fog and choosing a victim, player trades, and a two-tab online room.
- **AI browser play-test (2026-12-03):** a Sonnet agent played the live site with Playwright. It played 14 solo turns against bots (setup, building, bank and player trades, an Omen, the Fog and a steal) and watched a full 4-bot game to a 10-Glow win. It played hot-seat through 57 hand-overs, including discards and trade answers by the non-current player. Online, it ran two contexts in one room and saw opponents' hands arrive as counts only, and the server refused six kinds of invalid action. It also checked offline install. It found no console errors. Its findings were fixed: bots offered trades too often, declined offers stayed open, and on phones the controls sat below the board. Not covered by it: building a Lantern or Beacon by hand, Windfall and Tithe, online trades and reconnects.
- **Never tested:** real phones and touch screens, sound on real speakers, real groups of people, long online sessions on the free server.

## Known limitations

- Desktop first. On phones the controls are pinned to the bottom of the screen, but the board is small and its tap targets are tight.
- Bots are heuristic, not search-based. A strong human should beat Normal.
- Only the base game: no expansions, custom maps or house-rule toggles yet.
- Online rooms live in server memory, so a server restart ends any games in progress. The free server sleeps after inactivity.

## Story

Zach wanted to play a game in this genre with friends and family, under its own name and look rather than a copy of an existing product. Lanternfall keeps the well-known mechanics (hex resource tiles, dice production, roads and settlements, trading, a blocker, development cards and two bonuses) and gives them a new world, new names, original art and an original visual style: a dark, glowing night archipelago.

## AI assistance and Zach's role

An AI coding agent (Claude Code) designed and built the whole project from Zach's brief: the rules engine, tests, bots, the SVG board art, the interface, the online server and this README. Zach chose the project, required an original identity, and set the look (dark, cinematic, rounded, hyper-modern), the scope (base rules, 2 to 4 players, bots, hot-seat, then online play) and the publication standard. The agent checked its own work with the tests and browser runs described above; Zach hasn't reviewed every detail.

## Attribution

- Fonts: Inter and Outfit (SIL Open Font License), via Fontsource.
- All art is drawn in SVG in this repo, and all sounds are synthesised in the browser. There are no third-party images or audio files.
- The settle-and-trade genre and its general mechanics are not owned by anyone. Lanternfall uses none of another game's names, card text or artwork.

## License

No license. All rights reserved; source is public to read.
