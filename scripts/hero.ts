// README hero GIF: run `npm run dev`, then `npx tsx scripts/hero.ts` (needs ffmpeg on PATH).
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { chromium } from "playwright";
import { seats, stage } from "./stage";

const url = process.argv[2] ?? "http://127.0.0.1:4310/";
const state = stage([250, 300, 350, 200, 400]);
state.players[0].hand = { wood: 2, brick: 2, wool: 1, grain: 2, ore: 1 };

const dir = "tmp-video";
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir, size: { width: 1280, height: 800 } } });
const page = await ctx.newPage();
const t0 = Date.now();
await page.goto(url);
await page.evaluate(([s, c]) => localStorage.setItem("lanternfall.local", JSON.stringify({ version: 3, state: s, config: { seats: c, pace: 0.7 } })), [state, seats] as const);
await page.reload();
await page.getByRole("button", { name: /Continue game/ }).click();
await page.locator(".board").waitFor();
await page.waitForTimeout(400);
const trim = ((Date.now() - t0) / 1000).toFixed(2);
await page.waitForTimeout(800);
await page.getByRole("button", { name: /^Roll/ }).click({ force: true });
await page.waitForTimeout(2200);
await page.getByRole("button", { name: /Settlement/ }).first().click({ force: true });
await page.waitForTimeout(700);
await page.locator(".vertex-target").first().click({ force: true });
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /End turn/ }).click({ force: true });
await page.waitForTimeout(5200);
await ctx.close();
await browser.close();
const video = readdirSync(dir).find((f) => f.endsWith(".webm"))!;
// Trim the page-load second, then a two-pass palette for a clean, small GIF.
execFileSync("ffmpeg", ["-y", "-ss", trim, "-i", `${dir}/${video}`, "-vf", "fps=10,scale=720:-1:flags=lanczos,palettegen=max_colors=128:stats_mode=diff", `${dir}/palette.png`]);
execFileSync("ffmpeg", ["-y", "-ss", trim, "-i", `${dir}/${video}`, "-i", `${dir}/palette.png`, "-lavfi", "fps=10,scale=720:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle", "docs/hero.gif"]);
rmSync(dir, { recursive: true, force: true });
console.log("docs/hero.gif written");
