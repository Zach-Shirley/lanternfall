import { describe, expect, it } from "vitest";
import {
  apply,
  legalSettlementSpots,
  legalRoadSpots,
  longestRoadLength,
  mustApply,
  stealTargets,
  tradeRatio,
  victoryPoints
} from "../src/engine/game";
import { Rng } from "../src/engine/rng";
import { COSTS, emptyHand, handOf, handSize, type GameState, type Resource } from "../src/engine/types";
import { afterSetup, blankMain, edgePath, fresh } from "./helpers";

/** Force the next roll to a total by searching for an RNG state that produces it. */
function rigRoll(s: GameState, total: number) {
  for (let seed = 1; seed < 100000; seed++) {
    const r = new Rng(seed);
    if (r.int(6) + 1 + (r.int(6) + 1) === total) {
      s.rng = seed;
      return;
    }
  }
  throw new Error("no seed");
}

function landTile(s: GameState, n?: number) {
  return s.board.tiles.find((t) => t.terrain !== "desert" && (n === undefined || t.number === n) && t.id !== s.robberTile)!;
}

describe("setup", () => {
  it("snakes placement order and pays the second Settlement's neighbours", () => {
    let s = fresh(3);
    expect(s.setup.order).toEqual([0, 1, 2, 2, 1, 0]);
    const placed: number[] = [];
    while (s.phase === "setup") {
      const p = s.setup.order[s.setup.pos];
      expect(s.current).toBe(p);
      if (s.setup.step === "settlement") {
        const at = legalSettlementSpots(s, p)[0];
        placed.push(at);
        s = mustApply(s, { type: "build", player: p, kind: "settlement", at });
      } else {
        s = mustApply(s, { type: "build", player: p, kind: "road", at: legalRoadSpots(s, p)[0] });
      }
    }
    expect(s.phase).toBe("roll");
    expect(s.current).toBe(0);
    // Player 2's second Settlement was the 4th placed; first-round Settlements pay nothing.
    const second = placed[3];
    const expected = s.board.vertices[second].tiles.filter((t) => s.board.tiles[t].terrain !== "desert").length;
    expect(handSize(s.players[2].hand)).toBe(expected);
  });

  it("rejects out-of-turn and wrong-step placements", () => {
    const s = fresh(3);
    expect(apply(s, { type: "build", player: 1, kind: "settlement", at: 0 }).ok).toBe(false);
    expect(apply(s, { type: "build", player: 0, kind: "road", at: 0 }).ok).toBe(false);
    const s2 = mustApply(s, { type: "build", player: 0, kind: "settlement", at: 0 });
    const far = s2.board.edges.find((e) => e.a !== 0 && e.b !== 0)!;
    expect(apply(s2, { type: "build", player: 0, kind: "road", at: far.id }).ok).toBe(false);
  });
});

describe("production", () => {
  it("pays 1 per Settlement and 2 per City on the rolled number", () => {
    const s = blankMain(3);
    s.phase = "roll";
    const tile = landTile(s, 6);
    const [v1, , v3] = tile.vertices;
    s.buildings[v1] = { owner: 0, kind: "settlement" };
    s.buildings[v3] = { owner: 1, kind: "city" };
    rigRoll(s, 6);
    const r = mustApply(s, { type: "roll", player: 0 });
    expect(r.phase).toBe("main");
    expect(r.players[0].hand[tile.terrain as Resource]).toBeGreaterThanOrEqual(1);
    expect(r.players[1].hand[tile.terrain as Resource]).toBeGreaterThanOrEqual(2);
    expect(r.lastProduction?.roll).toBe(6);
  });

  it("the robber blocks its tile", () => {
    const s = blankMain(3);
    s.phase = "roll";
    const tile = landTile(s, 8);
    // Use only a tile whose other 8-tile won't also pay this corner.
    const v = tile.vertices.find((x) => s.board.vertices[x].tiles.every((t) => t === tile.id || s.board.tiles[t].number !== 8))!;
    s.buildings[v] = { owner: 0, kind: "settlement" };
    s.robberTile = tile.id;
    rigRoll(s, 8);
    const r = mustApply(s, { type: "roll", player: 0 });
    expect(handSize(r.players[0].hand)).toBe(0);
  });

  it("when the bank can't cover two claimants, nobody gets that resource", () => {
    const s = blankMain(3);
    s.phase = "roll";
    // A tile whose number and terrain no other tile shares, so only it pays this resource.
    const tile = s.board.tiles.find(
      (t) => t.terrain !== "desert" && t.id !== s.robberTile && !s.board.tiles.some((o) => o.id !== t.id && o.number === t.number && o.terrain === t.terrain)
    )!;
    const res = tile.terrain as Resource;
    s.buildings[tile.vertices[0]] = { owner: 0, kind: "city" };
    s.buildings[tile.vertices[3]] = { owner: 1, kind: "city" };
    s.bank[res] = 3;
    rigRoll(s, tile.number!);
    if (tile.number === 7) throw new Error("impossible");
    const r = mustApply(s, { type: "roll", player: 0 });
    expect(r.players[0].hand[res]).toBe(0);
    expect(r.players[1].hand[res]).toBe(0);
    expect(r.bank[res]).toBe(3);
  });

  it("a single claimant takes what's left in the bank", () => {
    const s = blankMain(3);
    s.phase = "roll";
    const tile = landTile(s, 9);
    const res = tile.terrain as Resource;
    s.buildings[tile.vertices[0]] = { owner: 2, kind: "city" };
    s.bank[res] = 1;
    rigRoll(s, 9);
    const r = mustApply(s, { type: "roll", player: 0 });
    expect(r.players[2].hand[res]).toBe(1);
    expect(r.bank[res]).toBe(0);
  });
});

describe("building", () => {
  it("charges the right costs and enforces the distance rule", () => {
    const s = blankMain(3);
    const v = 10;
    s.buildings[v] = { owner: 0, kind: "settlement" };
    const neighbor = s.board.vertices[v].neighbors[0];
    s.players[0].hand = handOf({ wood: 5, brick: 5, wool: 5, grain: 5, ore: 5 });
    // A road from the settlement towards its neighbour.
    const e = s.board.vertices[v].edges.find((x) => [s.board.edges[x].a, s.board.edges[x].b].includes(neighbor))!;
    const s2 = mustApply(s, { type: "build", player: 0, kind: "road", at: e });
    expect(s2.players[0].hand.wood).toBe(4);
    expect(s2.players[0].hand.brick).toBe(4);
    expect(s2.players[0].roadsLeft).toBe(14);
    // Neighbour corner is too close to the existing Settlement.
    expect(apply(s2, { type: "build", player: 0, kind: "settlement", at: neighbor }).ok).toBe(false);
  });

  it("needs a connected Road for a Settlement after setup", () => {
    const s = blankMain(3);
    s.players[0].hand = handOf({ wood: 1, brick: 1, wool: 1, grain: 1 });
    expect(apply(s, { type: "build", player: 0, kind: "settlement", at: 20 }).ok).toBe(false);
    const { edges, vertices } = edgePath(s, 20, 2);
    s.buildings[vertices[2]] = { owner: 0, kind: "settlement" };
    s.roads[edges[0]] = 0;
    s.roads[edges[1]] = 0;
    const r = mustApply(s, { type: "build", player: 0, kind: "settlement", at: 20 });
    expect(r.buildings[20]).toEqual({ owner: 0, kind: "settlement" });
    expect(handSize(r.players[0].hand)).toBe(0);
    expect(victoryPoints(r, 0)).toBe(2);
  });

  it("Roads can't pass through an opponent's Settlement", () => {
    const s = blankMain(3);
    const { edges, vertices } = edgePath(s, 5, 2);
    s.roads[edges[0]] = 0;
    s.buildings[vertices[1]] = { owner: 1, kind: "settlement" };
    s.players[0].hand = handOf({ wood: 1, brick: 1 });
    expect(apply(s, { type: "build", player: 0, kind: "road", at: edges[1] }).ok).toBe(false);
  });

  it("upgrades a Settlement to a City for 2 Grain + 3 Ore", () => {
    const s = blankMain(3);
    s.buildings[3] = { owner: 0, kind: "settlement" };
    s.players[0].settlementsLeft = 4;
    s.players[0].hand = handOf({ grain: 2, ore: 2 });
    expect(apply(s, { type: "build", player: 0, kind: "city", at: 3 }).ok).toBe(false);
    s.players[0].hand.ore = 3;
    const r = mustApply(s, { type: "build", player: 0, kind: "city", at: 3 });
    expect(r.buildings[3]?.kind).toBe("city");
    expect(r.players[0].settlementsLeft).toBe(5);
    expect(r.players[0].citiesLeft).toBe(3);
    expect(victoryPoints(r, 0)).toBe(2);
    // Can't build a City on someone else's Settlement.
    r.buildings[30] = { owner: 1, kind: "settlement" };
    r.players[0].hand = handOf({ grain: 2, ore: 3 });
    expect(apply(r, { type: "build", player: 0, kind: "city", at: 30 }).ok).toBe(false);
  });

  it("enforces piece limits", () => {
    const s = blankMain(3);
    s.buildings[3] = { owner: 0, kind: "settlement" };
    s.players[0].citiesLeft = 0;
    s.players[0].hand = handOf({ grain: 2, ore: 3 });
    expect(apply(s, { type: "build", player: 0, kind: "city", at: 3 }).ok).toBe(false);
  });

  it("can't build before rolling or on another player's turn", () => {
    const s = afterSetup(3);
    s.players[0].hand = handOf({ wood: 5, brick: 5 });
    const spot = legalRoadSpots({ ...s, phase: "main" }, 0)[0];
    expect(apply(s, { type: "build", player: 0, kind: "road", at: spot }).ok).toBe(false);
    s.phase = "main";
    expect(apply(s, { type: "build", player: 1, kind: "road", at: spot }).ok).toBe(false);
    expect(apply(s, { type: "build", player: 0, kind: "road", at: spot }).ok).toBe(true);
  });
});

describe("the robber (robber)", () => {
  it("a 7 makes big hands discard half, then the roller moves the robber and steals", () => {
    const s = blankMain(3);
    s.phase = "roll";
    s.players[0].hand = handOf({ wood: 3, brick: 2 }); // 5: safe
    s.players[1].hand = handOf({ wood: 4, wool: 5 }); // 9: discards 4
    s.players[2].hand = handOf({ grain: 8 }); // 8: discards 4
    rigRoll(s, 7);
    let r = mustApply(s, { type: "roll", player: 0 });
    expect(r.phase).toBe("discard");
    expect(r.pendingDiscard).toEqual([0, 4, 4]);
    expect(apply(r, { type: "discard", player: 1, cards: handOf({ wood: 3 }) }).ok).toBe(false);
    expect(apply(r, { type: "discard", player: 0, cards: handOf({ wood: 1 }) }).ok).toBe(false);
    r = mustApply(r, { type: "discard", player: 1, cards: handOf({ wood: 2, wool: 2 }) });
    expect(r.phase).toBe("discard");
    r = mustApply(r, { type: "discard", player: 2, cards: handOf({ grain: 4 }) });
    expect(r.phase).toBe("robber");
    expect(handSize(r.players[1].hand)).toBe(5);

    const target = landTile(r);
    r.buildings[target.vertices[0]] = { owner: 1, kind: "settlement" };
    expect(apply(r, { type: "moveRobber", player: 0, tile: r.robberTile, victim: null }).ok).toBe(false);
    expect(apply(r, { type: "moveRobber", player: 0, tile: target.id, victim: null }).ok).toBe(false);
    expect(apply(r, { type: "moveRobber", player: 0, tile: target.id, victim: 2 }).ok).toBe(false);
    const after = mustApply(r, { type: "moveRobber", player: 0, tile: target.id, victim: 1 });
    expect(after.robberTile).toBe(target.id);
    expect(handSize(after.players[0].hand)).toBe(6);
    expect(handSize(after.players[1].hand)).toBe(4);
    expect(after.phase).toBe("main");
  });

  it("no discards: straight to moving the robber; no victims means no steal", () => {
    const s = blankMain(3);
    s.phase = "roll";
    rigRoll(s, 7);
    const r = mustApply(s, { type: "roll", player: 0 });
    expect(r.phase).toBe("robber");
    const tile = landTile(r);
    expect(stealTargets(r, tile.id, 0)).toEqual([]);
    const after = mustApply(r, { type: "moveRobber", player: 0, tile: tile.id, victim: null });
    expect(after.phase).toBe("main");
  });

  it("you can't steal from yourself or from an empty hand", () => {
    const s = blankMain(3);
    const tile = landTile(s);
    s.buildings[tile.vertices[0]] = { owner: 0, kind: "settlement" };
    s.buildings[tile.vertices[3]] = { owner: 2, kind: "settlement" };
    expect(stealTargets(s, tile.id, 0)).toEqual([]);
    s.players[2].hand.wood = 1;
    expect(stealTargets(s, tile.id, 0)).toEqual([2]);
  });

  it("a Knight before rolling moves the robber then returns to the roll", () => {
    const s = afterSetup(3);
    s.players[0].devCards = ["knight"];
    let r = mustApply(s, { type: "playDev", player: 0, dev: "knight" });
    expect(r.phase).toBe("robber");
    const tile = r.board.tiles.find((t) => t.id !== r.robberTile && stealTargets(r, t.id, 0).length === 0)!;
    r = mustApply(r, { type: "moveRobber", player: 0, tile: tile.id, victim: null });
    expect(r.phase).toBe("roll");
    expect(r.players[0].knightsPlayed).toBe(1);
    expect(apply(r, { type: "playDev", player: 0, dev: "knight" }).ok).toBe(false);
  });
});

describe("DevCards", () => {
  it("new DevCards wait a turn and only one plays per turn", () => {
    const s = blankMain(3);
    s.players[0].hand = { ...COSTS.dev };
    let r = mustApply(s, { type: "buyDev", player: 0 });
    expect(r.deck).toHaveLength(24);
    expect(r.players[0].newDevCards).toHaveLength(1);
    r.players[0].newDevCards = ["yearOfPlenty"];
    expect(apply(r, { type: "playDev", player: 0, dev: "yearOfPlenty", resources: ["wood", "wood"] }).ok).toBe(false);
    r = mustApply(r, { type: "endTurn", player: 0 });
    expect(r.players[0].devCards).toEqual(["yearOfPlenty"]);
  });

  it("YearOfPlenty, Monopoly and Road Building", () => {
    const s = blankMain(3);
    s.players[0].devCards = ["yearOfPlenty", "monopoly", "roadBuilding"];
    let r = mustApply(s, { type: "playDev", player: 0, dev: "yearOfPlenty", resources: ["ore", "grain"] });
    expect(r.players[0].hand).toEqual(handOf({ ore: 1, grain: 1 }));
    expect(apply(r, { type: "playDev", player: 0, dev: "monopoly", resources: ["wood"] }).ok).toBe(false);

    const t = blankMain(3);
    t.players[0].devCards = ["monopoly"];
    t.players[1].hand = handOf({ wool: 3, wood: 1 });
    t.players[2].hand = handOf({ wool: 2 });
    r = mustApply(t, { type: "playDev", player: 0, dev: "monopoly", resources: ["wool"] });
    expect(r.players[0].hand.wool).toBe(5);
    expect(r.players[1].hand).toEqual(handOf({ wood: 1 }));

    const c = blankMain(3);
    c.buildings[12] = { owner: 0, kind: "settlement" };
    c.players[0].devCards = ["roadBuilding"];
    r = mustApply(c, { type: "playDev", player: 0, dev: "roadBuilding" });
    expect(r.phase).toBe("roadBuilding");
    r = mustApply(r, { type: "build", player: 0, kind: "road", at: legalRoadSpots(r, 0)[0] });
    r = mustApply(r, { type: "build", player: 0, kind: "road", at: legalRoadSpots(r, 0)[0] });
    expect(r.phase).toBe("main");
    expect(r.players[0].roadsLeft).toBe(13);
    expect(handSize(r.players[0].hand)).toBe(0);
  });

  it("VictoryPoints count as hidden victory points", () => {
    const s = blankMain(3);
    s.players[0].devCards = ["victoryPoint", "victoryPoint"];
    expect(victoryPoints(s, 0)).toBe(2);
  });

  it("the Largest Army goes to the first with 3 Knights and moves only on a strictly larger count", () => {
    let s = blankMain(3);
    const playKnight = (st: GameState, p: number) => {
      st.current = p;
      st.phase = "main";
      st.devPlayedThisTurn = false;
      st.players[p].devCards.push("knight");
      let r = mustApply(st, { type: "playDev", player: p, dev: "knight" });
      const tile = r.board.tiles.find((t) => t.id !== r.robberTile)!;
      r = mustApply(r, { type: "moveRobber", player: p, tile: tile.id, victim: null });
      return r;
    };
    for (let i = 0; i < 3; i++) s = playKnight(s, 1);
    expect(s.largestArmy).toBe(1);
    for (let i = 0; i < 3; i++) s = playKnight(s, 2);
    expect(s.largestArmy).toBe(1);
    s = playKnight(s, 2);
    expect(s.largestArmy).toBe(2);
    expect(victoryPoints(s, 2)).toBe(2);
  });
});

describe("Longest Road", () => {
  it("needs 5, passes only on a strictly longer road, and breaks on an enemy Settlement", () => {
    const s = blankMain(3);
    const path = edgePath(s, 0, 7);
    for (const e of path.edges.slice(0, 4)) s.roads[e] = 0;
    s.buildings[path.vertices[0]] = { owner: 0, kind: "settlement" };
    s.players[0].hand = handOf({ wood: 3, brick: 3 });
    let r = mustApply(s, { type: "build", player: 0, kind: "road", at: path.edges[4] });
    expect(longestRoadLength(r, 0)).toBe(5);
    expect(r.longestRoad).toBe(0);
    expect(victoryPoints(r, 0)).toBe(3);

    // An opponent Settlement in the middle (vertex 3) cuts it into 3 + 2.
    r.current = 1;
    r.buildings[path.vertices[3]] = null;
    const mid = path.vertices[3];
    // Give player 1 a road to the middle corner so the Settlement is legal.
    const spur = r.board.vertices[mid].edges.find((e) => !path.edges.includes(e))!;
    r.roads[spur] = 1;
    r.players[1].hand = { ...COSTS.settlement };
    r = mustApply(r, { type: "build", player: 1, kind: "settlement", at: mid });
    expect(longestRoadLength(r, 0)).toBe(3);
    expect(r.longestRoad).toBeNull();
  });

  it("a tie keeps the current holder", () => {
    const s = blankMain(2);
    const a = edgePath(s, 0, 5);
    for (const e of a.edges.slice(0, 4)) s.roads[e] = 0;
    s.players[0].hand = handOf({ wood: 1, brick: 1 });
    let r = mustApply(s, { type: "build", player: 0, kind: "road", at: a.edges[4] });
    expect(r.longestRoad).toBe(0);
    // A second five-long path that shares no corner with the first.
    const near = new Set(a.vertices.flatMap((v) => [v, ...r.board.vertices[v].neighbors]));
    let b: ReturnType<typeof edgePath> | null = null;
    for (const v of r.board.vertices) {
      if (near.has(v.id)) continue;
      try {
        const cand = edgePath(r, v.id, 5);
        if (cand.vertices.every((x) => !near.has(x))) {
          b = cand;
          break;
        }
      } catch {
        /* no path from here */
      }
    }
    expect(b).not.toBeNull();
    for (const e of b!.edges.slice(0, 4)) r.roads[e] = 1;
    r.current = 1;
    r.players[1].hand = handOf({ wood: 1, brick: 1 });
    r = mustApply(r, { type: "build", player: 1, kind: "road", at: b!.edges[4] });
    expect(longestRoadLength(r, 1)).toBe(5);
    expect(r.longestRoad).toBe(0);
  });
});

describe("trading", () => {
  it("uses 4:1 by default, 3:1 and 2:1 at harbors", () => {
    const s = blankMain(3);
    expect(tradeRatio(s, 0, "wood")).toBe(4);
    const any = s.board.harbors.find((h) => h.kind === "any")!;
    s.buildings[s.board.edges[any.edge].a] = { owner: 0, kind: "settlement" };
    expect(tradeRatio(s, 0, "wood")).toBe(3);
    const special = s.board.harbors.find((h) => h.kind === "ore")!;
    s.buildings[s.board.edges[special.edge].b] = { owner: 0, kind: "settlement" };
    expect(tradeRatio(s, 0, "ore")).toBe(2);
    s.players[0].hand = handOf({ ore: 2 });
    const r = mustApply(s, { type: "bankTrade", player: 0, give: "ore", get: "wood" });
    expect(r.players[0].hand).toEqual(handOf({ wood: 1 }));
  });

  it("player trades need acceptance and enough cards", () => {
    const s = blankMain(3);
    s.players[0].hand = handOf({ wood: 2 });
    s.players[1].hand = handOf({ ore: 1 });
    let r = mustApply(s, { type: "offerTrade", player: 0, give: handOf({ wood: 2 }), get: handOf({ ore: 1 }) });
    expect(apply(r, { type: "acceptOffer", player: 0, partner: 1 }).ok).toBe(false);
    expect(apply(r, { type: "respondTrade", player: 2, accept: true }).ok).toBe(false);
    r = mustApply(r, { type: "respondTrade", player: 2, accept: false });
    r = mustApply(r, { type: "respondTrade", player: 1, accept: true });
    r = mustApply(r, { type: "acceptOffer", player: 0, partner: 1 });
    expect(r.players[0].hand).toEqual(handOf({ ore: 1 }));
    expect(r.players[1].hand).toEqual(handOf({ wood: 2 }));
    expect(r.trade).toBeNull();
  });
});

describe("trade offers", () => {
  it("an offer everyone declines closes itself", () => {
    const s = blankMain(3);
    s.players[0].hand = handOf({ wood: 1 });
    let r = mustApply(s, { type: "offerTrade", player: 0, give: handOf({ wood: 1 }), get: handOf({ ore: 1 }) });
    r = mustApply(r, { type: "respondTrade", player: 1, accept: false });
    expect(r.trade).not.toBeNull();
    r = mustApply(r, { type: "respondTrade", player: 2, accept: false });
    expect(r.trade).toBeNull();
  });
});

describe("winning", () => {
  it("the current player wins on reaching 10 Glow during their turn", () => {
    const s = blankMain(3);
    const spots = [0, 8, 16, 24, 33, 41, 50];
    let placed = 0;
    for (const v of spots) {
      if (s.board.vertices[v].neighbors.some((n) => s.buildings[n])) continue;
      s.buildings[v] = { owner: 0, kind: "city" };
      placed++;
      if (placed === 4) break;
    }
    s.players[0].devCards = ["victoryPoint"];
    expect(victoryPoints(s, 0)).toBe(9);
    s.players[0].hand = { ...COSTS.dev };
    s.deck.push("victoryPoint");
    const r = mustApply(s, { type: "buyDev", player: 0 });
    expect(r.phase).toBe("over");
    expect(r.winner).toBe(0);
    expect(apply(r, { type: "endTurn", player: 0 }).ok).toBe(false);
  });
});

describe("conservation", () => {
  it("resources are never created or destroyed across a random game", () => {
    let s = afterSetup(4, 3);
    const total = (st: GameState) => {
      const sum = emptyHand();
      for (const r of Object.keys(sum) as Resource[]) sum[r] = st.bank[r] + st.players.reduce((a, p) => a + p.hand[r], 0);
      return sum;
    };
    const start = total(s);
    for (let i = 0; i < 40; i++) {
      if (s.phase === "roll") s = mustApply(s, { type: "roll", player: s.current });
      if (s.phase === "discard") {
        for (let p = 0; p < 4; p++) {
          let need = s.pendingDiscard[p];
          if (!need) continue;
          const cards = emptyHand();
          for (const r of Object.keys(cards) as Resource[]) {
            const take = Math.min(need, s.players[p].hand[r]);
            cards[r] = take;
            need -= take;
          }
          s = mustApply(s, { type: "discard", player: p, cards });
        }
      }
      if (s.phase === "robber") {
        const tile = s.board.tiles.find((t) => t.id !== s.robberTile)!;
        const v = stealTargets(s, tile.id, s.current);
        s = mustApply(s, { type: "moveRobber", player: s.current, tile: tile.id, victim: v[0] ?? null });
      }
      expect(total(s)).toEqual(start);
      s = mustApply(s, { type: "endTurn", player: s.current });
    }
  });
});
