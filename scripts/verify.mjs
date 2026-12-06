import { chromium } from "playwright";
import fs from "node:fs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:47921";
const shots = "/tmp/pp-shots";
fs.mkdirSync(shots, { recursive: true });
const phone = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
};
const games = ["shake", "marble", "draw", "balance", "stack", "bugs", "cut", "simon", "memory", "frog", "fast", "numbers", "count"];

const browser = await chromium.launch({
  headless: true,
  args: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
});
const hostContext = await browser.newContext(phone);
const host = await hostContext.newPage();
const errors = [];
host.on("pageerror", (error) => errors.push(String(error)));

async function keepAwake(page) {
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
}
await keepAwake(host);

async function shot(page, name) {
  await page.screenshot({ path: `${shots}/${name}.png` });
  console.log("shot", name);
}

async function touchIfAsked(page) {
  const touch = page.locator("[data-testid=use-touch]");
  if (await touch.isVisible().catch(() => false)) await touch.click();
}

async function drive(page, game) {
  if (game === "shake") {
    await page.waitForSelector("[data-testid=shake-pad]");
    await page.evaluate(() => {
      const pad = document.querySelector("[data-testid=shake-pad]");
      for (let i = 0; i < 30; i += 1) pad?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 30 + i, clientY: 200 }));
    });
  } else if (game === "marble") {
    for (let round = 0; round < 3; round += 1) {
      await page.waitForSelector("[data-testid=marble-canvas], [data-testid=calibrate]", { timeout: 20000 });
      if (await page.locator("[data-testid=calibrate]").isVisible().catch(() => false)) await page.click("[data-testid=calibrate]");
      await page.waitForSelector("[data-testid=marble-canvas]", { timeout: 8000 });
      if (round < 2) await page.waitForSelector("[data-testid=calibrate]", { timeout: 20000 });
    }
  } else if (game === "draw") {
    for (let round = 0; round < 3; round += 1) {
      const pad = page.locator("[data-testid=draw-pad]");
      if ((await pad.count()) === 0) return;
      const state = await pad.getAttribute("data-state");
      if (state === "go" || state === "wait") await pad.click();
      await page.waitForTimeout(700);
    }
  } else if (game === "balance" || game === "bugs") {
    return;
  } else if (game === "stack") {
    for (let i = 0; i < 8; i += 1) {
      if ((await page.locator("[data-testid=stack-drop]").count()) === 0) return;
      await page.click("[data-testid=stack-drop]", { timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(120);
    }
  } else if (game === "cut") {
    for (let i = 0; i < 3; i += 1) await page.click("[data-testid=cut-next]");
  } else if (game === "simon") {
    for (let i = 0; i < 12; i += 1) {
      const action = await page.getAttribute("[data-testid=simon-prompt]", "data-action");
      if (!action || action === "done") return;
      if (action === "dont") {
        await page.waitForFunction((prev) => document.querySelector("[data-testid=simon-prompt]")?.getAttribute("data-action") !== prev, action, { timeout: 5000 });
      } else if (action === "hold") {
        const box = await page.locator("[data-testid=simon-hold]").boundingBox();
        if (!box) return;
        await page.mouse.move(box.x + 8, box.y + 8);
        await page.mouse.down();
        await page.waitForTimeout(700);
        await page.mouse.up();
      } else {
        await page.click(`[data-testid=simon-${action}]`);
      }
    }
  } else if (game === "memory") {
    await page.waitForSelector("[data-testid=memory-done]", { timeout: 8000 });
    await page.click("[data-testid=memory-done]");
  } else if (game === "frog") {
    for (let i = 0; i < 14; i += 1) {
      if ((await page.locator("[data-testid=frog-jump]").count()) === 0) return;
      await page.click("[data-testid=frog-jump]", { timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(180);
    }
  } else if (game === "fast") {
    for (let i = 0; i < 12; i += 1) await page.click("[data-testid=fast-pad]");
  } else if (game === "numbers") {
    const end = Date.now() + 52000;
    while (Date.now() < end && (await page.locator("[data-testid=dash-choice]").count()) > 0) {
      await page.locator("[data-testid=dash-choice][data-correct='1']").first().click({ timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(40);
    }
  } else if (game === "count") {
    for (let round = 0; round < 3; round += 1) {
      await page.waitForSelector("[data-testid=count-1]", { timeout: 8000 });
      await page.click("[data-testid=count-1]");
    }
  }
}

async function finishRound(page, timeout = 70000) {
  if (await page.locator("[data-testid=round-result]").isVisible().catch(() => false)) {
    await page.waitForSelector("[data-testid=round-result]", { state: "detached", timeout: 15000 }).catch(() => undefined);
  }
  await touchIfAsked(page);
  await page.waitForSelector("[data-testid=play]", { timeout: 20000 });
  const game = await page.locator("[data-testid=play]").getAttribute("data-game").catch(() => null);
  if (game) {
    console.log("playing", game);
    if (["stack", "bugs", "frog", "fast", "simon", "cut"].includes(game) && !fs.existsSync(`${shots}/${game}.png`)) await shot(page, game);
    await drive(page, game);
  }
  await page.waitForSelector("[data-testid=score-value], [data-testid=round-result], [data-testid=score-locked]", { timeout });
  return game;
}

try {
  await host.goto(base, { waitUntil: "domcontentloaded" });
  await host.waitForSelector("[data-testid=single-player]");
  await shot(host, "launch");
  if (process.env.ONLY !== "rooms") {
  await host.click("[data-testid=single-player]");
  await host.waitForSelector("[data-testid=single-menu]");
  await shot(host, "single");

  for (const game of games) {
    await host.click("[data-testid=practice]");
    await host.click(`[data-testid=play-${game}]`);
    await host.click("[data-testid=diff-easy]");
    await host.click("[data-testid=start-practice]");
    await finishRound(host, game === "numbers" || game === "marble" ? 80000 : 40000);
    const score = Number((await host.locator("[data-testid=score-value]").innerText()).trim());
    console.log(game, score);
    if (!Number.isFinite(score) || score < 0 || score > 100) throw new Error(`${game} score ${score}`);
    await host.click("[data-testid=back]");
  }

  await host.click("[data-testid=tournament-menu]");
  await host.click("[data-testid=rounds-3]");
  await host.click("[data-testid=diff-hard]");
  await host.click("[data-testid=start-tournament]");
  for (let round = 0; round < 3; round += 1) {
    await finishRound(host);
    if (round < 2) await host.click("[data-testid=next-game]");
    else await host.click("[data-testid=next-game]");
  }
  await host.waitForSelector("[data-testid=final-summary]");
  const summary = await host.locator("[data-testid=final-summary]").innerText();
  if (!/hard/i.test(summary)) throw new Error(summary);
  console.log("tournament 3 ok");
  await host.click("[data-testid=back]");

  for (const count of [5, 9]) {
    await host.click("[data-testid=tournament-menu]");
    await host.click(`[data-testid=rounds-${count}]`);
    await host.click("[data-testid=diff-medium]");
    await host.click("[data-testid=start-tournament]");
    await finishRound(host);
    const label = await host.locator("[data-testid=round-label]").innerText();
    if (!new RegExp(`of ${count}`, "i").test(label) || !/round\s*1/i.test(label)) throw new Error(label);
    console.log("tournament length", label);
    await host.goto(base);
    await host.click("[data-testid=single-player]");
  }
  }

  async function hostTournament(pick, rounds = 3) {
    await host.goto(base);
    await host.click("[data-testid=multiplayer]");
    await host.fill("[data-testid=host-name]", "Ada");
    await host.click("[data-testid=host-create]");
    await host.waitForSelector("[data-testid=room-code]");
    if (pick === "random") await shot(host, "multi_setup");
    const code = (await host.locator("[data-testid=room-code]").innerText()).trim();
    const guestBrowser = await chromium.launch({
      headless: true,
      args: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
    });
    const guestContext = await guestBrowser.newContext(phone);
    const guest = await guestContext.newPage();
    await keepAwake(guest);
    guest.on("pageerror", (error) => errors.push(`guest ${error}`));
    await guest.goto(`${base}/?room=${code}`);
    await guest.fill("[data-testid=join-name]", "Bea");
    await guest.click("[data-testid=join-go]");
    await host.waitForSelector("[data-testid=player-row]:has-text('Bea')");
    await host.click(`[data-testid=rounds-${rounds}]`);
    await host.click(`[data-testid=pick-${pick}]`);
    await host.click("[data-testid=diff-easy]");
    await host.click("[data-testid=start-game]");
    return { guest, guestContext, guestBrowser };
  }

async function bothFinish(guest) {
  await Promise.all([finishRound(host, 90000), finishRound(guest, 90000)]);
    await host.waitForSelector("[data-testid=round-result]");
    await guest.waitForSelector("[data-testid=round-result]");
    await host.waitForFunction(() => {
      const text = document.querySelector("[data-testid=round-result]")?.textContent ?? "";
      return text.includes("Ada") && text.includes("Bea") && !text.includes("—");
    }, { timeout: 20000 });
  }

  {
    const { guest, guestContext, guestBrowser } = await hostTournament("random");
    for (let round = 0; round < 3; round += 1) {
      await bothFinish(guest);
      await host.click("[data-testid=next-round]");
    }
    await host.waitForSelector("[data-testid=podium]");
    await guest.waitForSelector("[data-testid=podium]");
    console.log("random room ok");
    await guestContext.close();
    await guestBrowser.close();
  }

  {
    const { guest, guestContext, guestBrowser } = await hostTournament("host");
    for (const game of ["fast", "bugs", "draw"]) {
      await host.click(`[data-testid=game-choice-${game}]`);
      await bothFinish(guest);
      await host.click("[data-testid=next-round]");
    }
    await host.waitForSelector("[data-testid=podium]");
    console.log("host room ok");
    await guestContext.close();
    await guestBrowser.close();
  }

  {
    const { guest, guestContext, guestBrowser } = await hostTournament("vote");
    for (let round = 0; round < 3; round += 1) {
      await host.waitForSelector("[data-testid=vote-fast]");
      await guest.waitForSelector("[data-testid=vote-fast]");
      await host.click("[data-testid=vote-fast]");
      await guest.click("[data-testid=vote-fast]");
      await bothFinish(guest);
      await host.click("[data-testid=next-round]");
    }
    await host.waitForSelector("[data-testid=podium]");
    const podium = await host.locator("[data-testid=podium]").innerText();
    if (!podium.includes("Ada") || !podium.includes("Bea")) throw new Error(podium);
    await shot(host, "podium");
    console.log("vote room ok");
    await guestContext.close();
    await guestBrowser.close();
  }

  if (errors.length) throw new Error(errors.join("\n"));
  console.log("verify ok");
} catch (error) {
  await shot(host, "failure").catch(() => undefined);
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
