# Hex Settlers

A settle-and-trade board game for 2 to 6 players in the browser. Build settlements and cities on a hex island, connect them with roads, trade Wood, Brick, Wool, Grain and Ore with the other players and the bank, and keep the robber off your tiles. The first to reach 10 VP on their own turn wins.

You can play against bots, with friends passing one screen, or online with friends on their own devices, with bots filling any empty seats.

**Status: playable, v0.3 (December 2026).** The full base rules work, along with bots, hot-seat play and online rooms. v0.2 added phone controls with tap-to-confirm, harder-to-exploit bots and some animation. v0.3 replaced the neon night theme and invented names with a classic tabletop look (blue sea, sand border, printed-style tiles) and the genre's plain terms. Later v0.3 passes added 5-6 player games on a larger island, a full game log panel, an end-of-game stats screen, board animation (tiles deal in, roads grow, waves drift, a number-token roll pop, confetti on a win) and fixed the phone menu and confirm card. The 5-6 player game has the extra building phase between turns, and table options set the points target, a friendly robber and balanced dice. Scripted tests and AI browser play-tests have played it; real groups of people and real phones haven't yet.

**Play it:** https://lanternfall-seven.vercel.app (mirror on GitHub Pages: https://zach-shirley.github.io/lanternfall/, rebuilt on every push to `main`)

Online rooms use a free server that sleeps when nobody is playing. The first connection can take up to a minute, and the game says so while it waits. Bot and hot-seat games need no server and work offline once installed.

![A turn against three bots: the player rolls, resource sparks fly from the producing tiles to the settlements, the player builds a new settlement and ends the turn, then a bot sends a Knight and moves the robber onto it](docs/hero.gif)

| Game | Menu | Phone |
|---|---|---|
| ![A game in progress against three bots: settlements, cities and roads on a hex island in a blue sea, the robber on one tile, players and build costs on the right](docs/game.png) | ![The start menu with seat setup](docs/menu.png) | <img src="docs/phone.png" alt="The board at phone width, with the build buttons, dice, Trade and End turn pinned to the bottom" width="220"> |

| 5-6 players | End-of-game stats |
|---|---|
| ![A six-player game on the larger 30-tile island with two deserts](docs/six-players.png) | ![The end-of-game Stats tab: a dice histogram against the expected spread and a per-player stats table](docs/stats.png) |

## How to play in 30 seconds

1. **Place two Settlements and two Roads** at the start. Pick corners touching good numbers: 6 and 8 come up most, and the dots under each number show how often.
2. **Roll on your turn.** Every tile showing that number pays a card to each Settlement on its corners (two to a City).
3. **Spend the cards:** Roads stretch your network, Settlements are worth 1 VP, Cities upgrade a Settlement to 2, and development cards are surprise cards. Trade with other players or the bank (4 for 1, better at a harbor) for what you're missing.
4. **A 7 brings the robber.** Anyone holding more than 7 cards drops half, and the roller parks the robber on a tile to stop it producing and steal a card.
5. **First to 10 VP on their own turn wins.**

On a phone, tap a build button, then tap a spot on the board, then tap **Place** to confirm.

## Rules in full

| Thing | What it is |
|---|---|
| **Wood, Brick, Wool, Grain, Ore** | The five resources, from Forests, Hills, Pasture, Fields and Mountains. The Desert produces nothing. |
| **Settlement** (Wood + Brick + Wool + Grain) | 1 VP. Goes on a corner joined to your Road, with no other building on a neighbouring corner. |
| **City** (2 Grain + 3 Ore) | Upgrades your Settlement to 2 VP, and it collects double. |
| **Road** (Wood + Brick) | A road along an edge, extending your network. |
| **Development card** (Wool + Grain + Ore) | A random card: Knight (move the robber and steal), Victory Point (+1 hidden VP), Road Building (2 free Roads), Year of Plenty (take 2 resources), Monopoly (everyone hands you all of one resource). One per turn, never on the turn you drew it. |
| **The robber** | On a roll of 7, anyone holding more than 7 cards drops half, then the roller moves the robber. Its tile stops producing, and the roller steals a card from someone with a building there. |
| **Harbors** | Coastal harbors. Trade 3 of a kind for 1, or 2 of the named resource for 1. The bank's normal rate is 4:1. |
| **Longest Road / Largest Army** | +2 VP each: an unbroken road of 5 or more, and 3 or more Knights played. To take one from its holder you must strictly beat them. An enemy Settlement can cut a road. |

Setup is a snake draft: each player places a Settlement and a Road, then everyone does it again in reverse order. Your second Settlement pays one card from each tile it touches. Each turn you roll two dice, every tile with that number pays its neighbours, and then you build, trade and end your turn. The **Rules** button in the game has the same summary.

**5 or 6 players** play on a larger 30-tile island (rows of 3-4-5-6-5-4-3) with two deserts, 28 number tokens, 11 harbors, 24 of each resource in the bank and a 34-card development deck (20 Knights, 5 Victory Points, 3 each of Road Building, Year of Plenty and Monopoly). After each turn there is an **extra building phase**: the other players, in turn order, may build or buy a development card (no trading, no playing cards), then tap **Done**. Players who can't afford anything are skipped automatically, and points gained this way only win once that player's own turn starts.

**Table options** (menu, or the host in an online room): **Points to win** 8, 10, 12 or 15; **Friendly robber**, which can't be placed next to a player with 2 or fewer visible points (unless that rules out every tile); and **Balanced dice**, which deal rolls from a shuffled deck of all 36 dice results and reshuffle with 4 left, so long droughts and streaks are rarer; and **Balanced map**, which keeps same-terrain tiles apart and caps every corner at 12 pips of number tokens. Bots play to the chosen target and respect the robber rule. Online, the server hides the order of the dice deck. The side panel lists any options that differ from the defaults.

**Game log and stats:** the **Log** button (or **Full log** in the side panel) shows the whole game grouped by round, filterable by player. When the game ends, the **Stats** tab shows a dice histogram against the expected spread, and for each player the cards they rolled, cards the robber blocked, steals made and suffered, discards, trades with players and the bank, development cards bought, Knights and road length.

Several humans can share one screen. Between turns a "Pass to …" screen keeps hands hidden, and it also comes up when another player must drop cards or answer a trade.

## Bots

- **Normal** scores corners by pips, resource variety and harbors, and plans Roads toward the best open corner with a shortest-path search. It picks what to build by how soon it can afford each option, given its production, and trades with the bank toward that goal. When it holds more than 7 cards it trades its biggest pile down so a 7 costs it less. It plays Knights to push the robber onto a rival and steal, and puts the robber on the leader's best tile.
- **Trading with Normal:** it offers one swap at most once a turn, when it is one or two cards short and the others hold enough cards to have what it wants. It accepts only when it gives away spare cards for something it needs. It wants better than 1-for-1 from anyone 2 or more VP ahead of it (or on 7 or more), refuses anyone on 8 or more, and stops saying yes once a player has made more than three offers in a turn. It judges "ahead" by visible VP only: it can't see hidden Victory Point cards.
- **Easy** picks among its top three corners at random, never offers trades and accepts trades at random.

`npm run sim -- 40` plays all-bot games. Measured on 2026-12-03 with seats 0-1 Normal and seats 2-3 Easy: Normal won 31 of 40 (29 of 40 in v0.1; the bots use some randomness, so runs vary), games averaged 76 turns (about 19 rounds), and there were 0 illegal moves.

`npx tsx scripts/bench/bench.ts 200 4` plays the current Normal bot against a frozen copy of the v0.1 bot, with mirrored seats. The v0.2 changes are aimed at being harder to exploit, not at beating other bots, and head to head they are even: 48.5% over 200 games, within noise of 50% (separate runs varied by about 5 points). A stricter trading rule, refusing even swaps with anyone even 1 VP ahead, cost about 5 points against other bots, so the bots use the softer rule above. Tuning tried during v0.2 (more weight on Cities, on Grain and Ore, or on new resources) did not beat v0.1 either, so the weights stayed. In v0.3, a robber that weighs rivals by how far ahead they are and how many cards they hold scored 44.8% over 600 games, and making fewer trade offers scored 41.7% over 600, so neither shipped. A later trading pass (2026-12-04, all over 600 games; the unchanged bot scored 48.0% in the same conditions) found that anything which cut the number of trades also cut strength: offering only when a rival visibly produces the card scored 43.5%, accepting swaps for resources the bot barely makes scored 44.7%, and trading with whichever taker is furthest behind scored about 1.5 points lower. What shipped is strength-neutral (46.7%, within noise): a bot asks for the resource its rivals produce most rather than the first one on its list, and gives its biggest spare pile, preferring one its rivals make least. Accepted offers per game stayed about the same (5.5 of 46 in 4-player games, 9.3 of 47 in 6-player). `npx tsx scripts/bench/trades.ts 100 4` prints these trade counts.

## Online

The host creates a room, chooses 2 to 6 seats and the bot level, and shares a five-letter code. Bots fill empty seats when the game starts. Every action is checked by the server, which runs the same rules engine as the browser, and each player is sent only their own cards: other hands arrive as counts, and the development card deck order and dice seed are hidden. A dropped player has 45 seconds to come back before a bot takes the seat, and they can reclaim it afterwards. A player who stalls for 2 minutes has one move made for them.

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

- **Rules tests** (`tests/rules.test.ts`, `tests/board.test.ts`) cover the board geometry (19 tiles, 54 corners, 72 edges; 30 tiles, 80 corners, 109 edges for 5-6 players, with 11 harbors on separate corners), deals with no touching 6/8, harbors that never share a corner, and the snake setup with its second-Settlement payout. Production tests check 1 per Settlement and 2 per City, that the robber blocks its tile, and the bank-shortage rule (two claimants get nothing, one claimant gets what's left). Building tests cover costs, the distance rule, connection, a road blocked by an enemy building, City upgrades and piece limits. Robber tests check discards on a 7, legal moves, steal targets and a Knight played before the roll. Option tests (`tests/options.test.ts`) cover clamping, bot games ending at 8 and 12 points, friendly-robber tiles, and balanced dice never repeating a result before the reshuffle; a server test checks the host's options reach the game and the dice deck stays hidden. Extra-building tests (`tests/extraBuild.test.ts`) cover turn order, skipping players who can't build, what is refused in that phase, card timing, winning only on your own turn, and bot-only 5- and 6-player games. There are also tests for development card timing and effects, the Largest Army, Longest Road (needing 5, ties, being cut), bank and harbor rates, player trades, winning, and resource conservation over a long game.
- **Bot tests** (`tests/bots.test.ts`) play 26 full games with 2 to 6 players at both levels and check that they finish with no illegal moves and in a reasonable number of turns, and that the end-of-game stats add up (steals made equal steals suffered). They also check the trade answers: a player fishing with a fourth offer gets refused, someone ahead on VP gets refused an even swap, and hidden Victory Point cards don't count toward "ahead".
- **Server tests** (`tests/server.test.ts`) create and join a room, check that only the host can start, that a seat can't act for another seat, and that bots fill seats. They also check that other hands are hidden and the RNG state is not sent, and that a seat resumes with its token and is refused with a wrong one.
- **Checked by hand in a browser:** setup, rolling, production flashes, building, the Knight, moving the robber and choosing a victim, player trades, and a two-tab online room.
- **Phone checks (v0.2):** scripted Playwright runs on an emulated iPhone 13 (390 by 664) checked that the hand fits above the bottom action bar, that the confirm card appears and places a Road, that the roll pop and sparks appear, and the game-over screen. `scripts/hero.ts` and `scripts/screenshots.ts` regenerate the README images.
- **AI browser play-test (2026-12-03):** a Sonnet agent played the live site with Playwright. It played 14 solo turns against bots (setup, building, bank and player trades, a development card, the robber and a steal) and watched a full 4-bot game to a 10 VP win. It played hot-seat through 57 hand-overs, including discards and trade answers by the non-current player. Online, it ran two contexts in one room and saw opponents' hands arrive as counts only, and the server refused six kinds of invalid action. It also checked offline install. It found no console errors. Its findings were fixed: bots offered trades too often, declined offers stayed open, and on phones the controls sat below the board. Not covered by it: building a Settlement or City by hand, Year of Plenty and Monopoly, online trades and reconnects.
- **Second AI play-test (2026-12-03, v0.2):** a Sonnet agent drove the local build with Playwright on an emulated iPhone 13 and on desktop.
  - It built Roads, Settlements and Cities by tap through the confirm step.
  - It moved the robber by tap, including the picker for a tile with two victims.
  - It played Year of Plenty and Monopoly, played through the discard, trade and Rules modals on a phone, and reached the game-over screen.
  - It fished for trades and confirmed the bots' refusals.
  - Online, it played discards, a Robber move and a human-to-human trade, and it saw no console errors.
  - Its findings were fixed:
    - four or more development cards widened the page on phones;
    - the bank row was clipped;
    - a closed tab couldn't get its online seat back (there is now a Rejoin button);
    - the "can't do that" message never went away and was too vague;
    - the board stayed scrolled away when a development card asked you to pick a tile;
    - bots made many offers you couldn't accept, with no reason given;
    - tap targets were small.
  - Not covered: an online game played to the end, Road Building, and Longest Road by hand.
- **Third AI play-test (2026-12-04, v0.3):** a Sonnet agent played a full desktop game against three Normal bots to a 10 VP win (setup, building, bank trades at 3:1 and 2:1, an accepted player trade, discards, the robber, Monopoly and Road Building), then 6+ turns on an emulated iPhone 13. It saw no console errors and no horizontal scrolling during play. Its findings were fixed:
    - on a phone the start menu was clipped, hiding the bot-level and speed buttons;
    - the phone Place/Cancel card covered your hand (it now sits on whichever half of the board is away from the spot you picked);
    - the bank tab gave no hint when nothing was affordable, and after a trade it let you pick a trade you could no longer afford;
    - the status line read "roadBuilding is building" during another player's Road Building;
    - the roll pop could cover the game-over screen.
  - Not fixed: bots still make many 1-for-1 offers that nobody takes. Throttling them cut offers by two thirds but measurably weakened the bots (below), so the old rule stayed.
- **Final AI play-test (2026-12-04, v0.3 with 5-6 players, log and stats):** a Sonnet agent played a full 6-player game through the interface against five bots (60 turns, Oriel won 10 to 6), 25 turns of a 2-player game, a 6-player game on an emulated iPhone 13 to turn 37, and a hot-seat game. It saw no console errors and no horizontal scrolling; the dice histogram summed to the roll count and steals made equalled steals suffered; the "Pass to …" screen hid the previous hand completely. Fixed from it: log rounds were numbered one off, the 6-player stats table hid columns on a phone (the label column now stays put and a hint says to swipe), and with 6 players the side-panel log was pushed off screen (player cards are now compact). Not exercised by it: Year of Plenty and Monopoly in the 6-player game.
- **5-6 player play-test (2026-12-04):** a Sonnet agent played full 5- and 6-player games to the end on desktop (106 turns each), a 6-player phone game to the end (81 turns), 36 turns of 5-player hot-seat (138 hand-overs, none leaked a hand), and Knight, Road Building, Year of Plenty and Monopoly through the interface (on a saved game edited to hold them). Bot delays were shortened for speed, so animation timing was not exercised. No console errors; the bank never went negative and every resource stayed at 24 cards in total; the stats matched the log. Fixed from it: the Road Building log line showed an internal name, the log cap (600 lines) dropped the start of a long 6-player game (now 1200), and on a phone a bot's trade offer could sit off screen (the action bar now shows a "tap to answer" chip). Trade log lines now say which cards changed hands.
- **Never tested:** real phones and touch screens (only emulated), sound on real speakers, real groups of people, long online sessions on the free server.

## Known limitations

- Desktop first. Phones work, with bigger tap targets, a confirm step for every placement and controls pinned to the bottom, but the board is still small on a phone, and none of this has been tried on a real device.
- Bots are heuristic, not search-based. A strong human should beat Normal.
- The base game plus a 5-6 player island and three table options; no other expansions or custom maps yet.
- Online rooms live in server memory, so a server restart ends any games in progress. The free server sleeps after inactivity.

## Story

Zach wanted to play a game in this genre with friends and family, under its own name and look rather than a copy of an existing product. Hex Settlers keeps the well-known mechanics (hex resource tiles, dice production, roads and settlements, trading, a blocker, development cards and two bonuses) with original art. It was called Lanternfall until v0.3. v0.1 and v0.2 also invented a new world (a dark, glowing night archipelago with Lanterns, Beacons, Causeways and the Fog). In v0.3 Zach asked for the look and words players already know instead: plain resource and piece names and a classic tabletop style, while keeping the art original. Zach also renamed it Hex Settlers, a plain name that says what it is. The repo and site address keep the old name.

## AI assistance and Zach's role

An AI coding agent (Claude Code) designed and built the whole project from Zach's brief: the rules engine, tests, bots, the SVG board art, the interface, the online server and this README. Zach chose the project, required an original identity, and set the look (first dark and cinematic, then in v0.3 a classic tabletop style with plain terms), the scope (base rules, 2 to 4 players, bots, hot-seat, then online play) and the publication standard. The agent checked its own work with the tests and browser runs described above; Zach hasn't reviewed every detail.

## Attribution

- Fonts: Inter and Outfit (SIL Open Font License), via Fontsource.
- All art is drawn in SVG in this repo, and all sounds are synthesised in the browser. There are no third-party images or audio files.
- The settle-and-trade genre and its general mechanics are not owned by anyone. Hex Settlers uses the genre's common plain words (wood, brick, settlement, city, road, robber and so on) but no other game's title, logo, card text or artwork.

## License

No license. All rights reserved; source is public to read.
