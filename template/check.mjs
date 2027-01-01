// Use only with the synthetic fixture from tests/demo.py. Keep local user archives out of tests.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { mkdirSync } from "node:fs";
const [file, output] = process.argv.slice(2);
const root = pathToFileURL(resolve(file)).href;
if (output) mkdirSync(output, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH,
  args: [
    "--enable-unsafe-swiftshader",
    "--use-gl=angle",
    "--disable-background-networking",
  ],
});
const page = await browser.newPage();
page.setDefaultTimeout(12000);
const failures = [];
await page.setRequestInterception(true);
page.on("request", (r) => {
  if (r.url().startsWith("file:") || /^(blob|data):/.test(r.url()))
    return r.continue();
  failures.push("unexpected network");
  return r.abort();
});
page.on("pageerror", (e) => failures.push(e.message.slice(0, 140)));
page.on("console", (msg) => {
  if (msg.type() === "error") failures.push(msg.text().slice(0, 115));
});
await page.emulateMediaFeatures([
  { name: "prefers-reduced-motion", value: "reduce" },
]);
try {
  for (const width of [1280, 390]) {
    const mobile = width < 600;
    await page.setViewport({
      width,
      height: mobile ? 844 : 800,
      isMobile: mobile,
      hasTouch: mobile,
    });
    const click = (s) => (mobile ? page.tap(s) : page.click(s));
    const shot = async (n) => {
      await wait(550);
      if (output)
        await page.screenshot({
          path: join(output, n + ".jpg"),
          type: "jpeg",
          quality: 90,
        });
    };
    for (const [i, theme] of [
      "original",
      "press",
      "jade",
      "blueprint",
    ].entries()) {
      const name = theme + "-" + width;
      await page.goto(root, { waitUntil: "load" });
      await page.waitForSelector(".dial");
      if (
        (await page.evaluate(
          () => document.documentElement.dataset.edition,
        )) !== theme
      ) {
        await click(".icon.theme");
        await page.waitForSelector("dialog[open].theme-sheet");
        await Promise.all([
          page.waitForFunction(
            (kind) => document.documentElement.dataset.edition === kind,
            {},
            theme,
          ),
          click(".theme-sheet section>button:nth-of-type(" + (i + 1) + ")"),
        ]);
      }
      await page.waitForSelector(".dial");
      await page.evaluate(() => document.fonts.ready);
      await wait(650);
      assert.equal(
        await page.$eval(".intro h1", (el) => el.textContent),
        "2024",
      );
      assert.equal(
        await page.$eval(".dial", (el) => el.getAttribute("aria-valuemax")),
        "366",
      );
      assert.equal(await page.$$eval(".tabs button", (els) => els.length), 4);
      assert.equal(
        await page.evaluate(() =>
          window.__year.counts.reduce((a, b) => a + b, 0),
        ),
        1303,
      );
      assert.equal(await page.evaluate(() => !!window.__review), false);
      await shot(name);
      if (!mobile) {
        await page.focus(".dial");
        await page.keyboard.press("End");
        assert.ok(
          await page.$eval(".dial", (el) =>
            el.getAttribute("aria-valuetext").startsWith("12.31"),
          ),
        );
        await page.keyboard.press("Escape");
      }
      for (const mode of ["星系", "矩阵", "日历"]) {
        await click('.tabs button[aria-label="' + mode + '"]');
        await page.waitForSelector(
          '.tabs button[aria-label="' + mode + '"][aria-pressed=true]',
        );
        await shot(name + "-" + mode);
        if (mode === "矩阵") {
          await click(".indexGrid button");
          await page.waitForSelector(".reader");
          await click(".icon.exit");
          await wait(260);
        }
      }
      await click(".rail button:nth-child(2)");
      await wait(480);
      assert.ok(
        await page.$eval(".c3-title", (n) => n.textContent.includes("二月")),
      );
      console.log(name, "OK");
      assert.deepEqual(failures, []);
    }
  }
} finally {
  await browser.close();
}
