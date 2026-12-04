import { describe, expect, it } from "vitest";
import { buildGeometry, generateBoard, tilesAreAdjacent } from "../src/engine/board";
import { Rng } from "../src/engine/rng";

describe("board", () => {
  it("has 19 tiles, 54 corners and 72 edges", () => {
    const b = buildGeometry();
    expect(b.tiles).toHaveLength(19);
    expect(b.vertices).toHaveLength(54);
    expect(b.edges).toHaveLength(72);
    expect(b.edges.filter((e) => e.tiles.length === 1)).toHaveLength(30);
  });

  it("deals the right terrain and numbers with no touching red numbers", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const b = generateBoard(new Rng(seed));
      const count = (t: string) => b.tiles.filter((x) => x.terrain === t).length;
      expect([count("wood"), count("brick"), count("wool"), count("grain"), count("ore"), count("desert")]).toEqual([4, 3, 4, 4, 3, 1]);
      expect(b.tiles.find((t) => t.terrain === "desert")!.number).toBeNull();
      const red = b.tiles.filter((t) => t.number === 6 || t.number === 8);
      expect(red).toHaveLength(4);
      for (const a of red) for (const c of red) if (a !== c) expect(tilesAreAdjacent(a, c)).toBe(false);
    }
  });

  it("places 9 harbors that never share a corner", () => {
    const b = generateBoard(new Rng(7));
    expect(b.harbors).toHaveLength(9);
    expect(b.harbors.filter((h) => h.kind === "any")).toHaveLength(4);
    const corners = b.harbors.flatMap((h) => [b.edges[h.edge].a, b.edges[h.edge].b]);
    expect(new Set(corners).size).toBe(18);
  });

  it("is deterministic per seed", () => {
    expect(generateBoard(new Rng(99))).toEqual(generateBoard(new Rng(99)));
  });
});
