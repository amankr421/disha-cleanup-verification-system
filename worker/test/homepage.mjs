import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { key } = JSON.parse(readFileSync(".private/access.json"));
const origin = "https://disha-stg-4155f13.aman06052004.workers.dev";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      isMobile: mobile,
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 950 },
    });
    await p.route("**/*", (route) =>
      route
        .request()
        .url()
        .startsWith(origin + "/")
        ? route.continue()
        : route.abort(),
    );
    assert.equal((await p.goto(origin)).status(), 403);
    await p.locator("input[name=key]").fill(key);
    const stats = Promise.all(
      ["issues", "communities", "rankings/users"].map(
        async (path) =>
          (
            await (
              await p.waitForResponse(origin + "/api/" + path + "?limit=1")
            ).json()
          ).total,
      ),
    );
    await p.getByText("Continue", { exact: true }).click();
    const counts = await stats;
    for (const [i, label] of [
      "Issues reported",
      "Communities active",
      "Leaderboard users",
    ].entries()) {
      const card = p.getByText(label, { exact: true }).locator("..");
      await card.getByText(String(counts[i]), { exact: true }).waitFor();
    }
    const cookie = (await p.context().cookies()).find(
      (x) => x.name === "__Host-disha_stage",
    );
    assert.ok(cookie.httpOnly && cookie.secure && cookie.sameSite === "Strict");
    console.log("PASS gate, browser cookie, homepage totals", mobile, counts);
    await p.close();
  }
} finally {
  await browser.close();
}
