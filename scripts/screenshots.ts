// README screenshots: run `npm run dev`, then `npx tsx scripts/screenshots.ts [url]`.
import { chromium } from "playwright";
import { simulate } from "../src/bots/simulate";

const url = process.argv[2] ?? "http://127.0.0.1:4310/";
const seats = [
  { name: "Player 1", kind: "human" },
  { name: "Corvin", kind: "bot", level: "normal" },
  { name: "Isolde", kind: "bot", level: "normal" },
  { name: "Thane", kind: "bot", level: "normal" }
];
// A mid-game position where it's the human's turn to roll.
let state = simulate(5, ["normal", "normal", "normal", "normal"], 700).final;
for (let cut = 700; cut < 1400 && !(state.phase === "roll" && state.current === 0); cut += 1) {
  state = simulate(5, ["normal", "normal", "normal", "normal"], cut).final;
}
const browser = await chromium.launch();
const shoot = async (name: string, width: number, height: number, game: boolean) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.goto(url);
  await page.evaluate(([s, c]) => localStorage.setItem("lanternfall.local", JSON.stringify({ version: 1, state: s, config: { seats: c, pace: 1 } })), [state, seats] as const);
  await page.reload();
  if (game) {
    await page.getByRole("button", { name: /Continue game/ }).click();
    await page.waitForTimeout(900);
  } else {
    await page.evaluate(() => localStorage.removeItem("lanternfall.local"));
    await page.reload();
    await page.waitForTimeout(600);
  }
  await page.screenshot({ path: `docs/${name}.png` });
  await page.close();
};
await shoot("game", 1440, 900, true);
await shoot("menu", 1200, 800, false);
await shoot("phone", 390, 844, true);
await browser.close();
console.log("screenshots written");
