// README screenshots: run `npm run dev`, then `npx tsx scripts/screenshots.ts [url]`.
import { chromium } from "playwright";
import { seats, stage } from "./stage";

const url = process.argv[2] ?? "http://127.0.0.1:4310/";
// A mid-game position where it's the human's turn to roll.
const state = stage([500, 450, 550, 400]);
const browser = await chromium.launch();
const shoot = async (name: string, width: number, height: number, game: boolean) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.goto(url);
  await page.evaluate(([s, c]) => localStorage.setItem("lanternfall.local", JSON.stringify({ version: 3, state: s, config: { seats: c, pace: 1 } })), [state, seats] as const);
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
