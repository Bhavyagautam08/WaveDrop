import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { DURATION_MS, encode, WIDTH, HEIGHT } from "../src/audio/protocol";
import { fixture } from "./accounts";
import { once } from "node:events";
import { writeWav } from "../src/audio/wav";

test("send, stop, download, recover from audio only and save the picture", async ({
  page,
}, info) => {
  const exceptions: string[] = [];
  page.on("pageerror", (e) => exceptions.push(e.message));
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Download WAV")).toBeEnabled();
  await expect(page.getByText("1:56")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: info.outputPath("desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("phone.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await button("Sign in").click();
  await expect(page.getByText(/Accounts are disabled/)).toBeVisible();
  await button("Close").click();
  await button("Start sending").click();
  await expect(page.getByRole("status")).toHaveText("Sending");
  await button("Stop sending").click();
  await expect(page.getByRole("status")).toHaveText("Ready");
  const download = page.waitForEvent("download");
  await button("Download WAV").click();
  const audio = await (await download).path();
  expect((await readFile(audio)).length).toBe(44 + 48 * DURATION_MS * 2);
  await button("Receive").click();
  await page.getByLabel("Import WAV", { exact: true }).setInputFiles({
    name: "bad.wav",
    mimeType: "audio/wav",
    buffer: Buffer.alloc(8),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Import WAV", { exact: true }).setInputFiles(audio);
  await expect(page.getByRole("status")).toHaveText("Complete");
  await page.screenshot({
    path: info.outputPath("decoded.png"),
    fullPage: true,
  });
  const saved = page.waitForEvent("download");
  await button("Save PNG").click();
  const png = await readFile(await (await saved).path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([96, 72]);
  await button("History").click();
  await expect(page.getByText("Imported WAV")).toBeVisible();
  await button("Close").click();
  await button("Send").click();
  await page.getByLabel("Choose photo", { exact: true }).setInputFiles({
    name: "received.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(page.getByText("received.png")).toBeVisible();
  expect(exceptions).toEqual([]);
});

test("register, sign out, sign back in and sync transfer history", async ({
  page,
}) => {
  const { app } = fixture();
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Server unavailable");
    await page.goto("http://127.0.0.1:" + address.port);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const dialog = page.getByRole("dialog");
    const credentials = async () => {
      await dialog.getByLabel("Email").fill("test@example.com");
      await dialog.getByLabel("Password").fill("example-password");
    };
    await button("Sign in").click();
    await button("Create an account").click();
    await credentials();
    await button("Create account").click();
    await button("Account").click();
    await button("Sign out").click();
    await button("Sign in").click();
    await credentials();
    await dialog.getByRole("button", { name: "Sign in" }).click();
    await expect(button("Account")).toBeVisible();
    await page.reload();
    await expect(button("Account")).toBeVisible();
    await button("Receive").click();
    const synced = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/transfers") && r.request().method() === "POST",
    );
    await page.getByLabel("Import WAV", { exact: true }).setInputFiles({
      name: "sample.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from(
        writeWav(encode(new Uint8ClampedArray(WIDTH * HEIGHT * 4)), 48000),
      ),
    });
    expect((await synced).status()).toBe(201);
    await button("History").click();
    await button("Clear local history").click();
    await dialog.getByRole("button", { name: "Account", exact: true }).click();
    await expect(dialog.getByText("Imported WAV")).toBeVisible();
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("live mic pipeline receives a simulated independent speaker offline", async ({}, info) => {
  test.setTimeout(DURATION_MS + 45000);
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([228, 60, 127, 255], i);
  const pcm = encode(pixels);
  const audio = new Float32Array(pcm.length + 48000 * 2);
  audio.set(pcm, 48000 * 2);
  const path = info.outputPath("mic.wav");
  await writeFile(path, new Uint8Array(writeWav(audio, 48000)));
  const browser = await chromium.launch({
    channel: process.env.PW_CHANNEL || undefined,
    args: [
      "--mute-audio",
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--use-file-for-fake-audio-capture=" + path,
    ],
  });
  try {
    const page = await browser.newPage();
    await page.goto(String(info.project.use.baseURL));
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.context().setOffline(true);
    await page.reload();
    await page.getByRole("button", { name: "Receive", exact: true }).click();
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page.getByRole("status")).toHaveText("Receiving", {
      timeout: 10000,
    });
    await expect(page.getByRole("status")).toHaveText("Complete", {
      timeout: DURATION_MS + 15000,
    });
    const result = await page
      .locator("canvas")
      .evaluate((canvas: HTMLCanvasElement) =>
        Array.from(canvas.getContext("2d")!.getImageData(40, 31, 1, 1).data),
      );
    for (const [i, component] of result.entries())
      expect(Math.abs(component - pixels[i])).toBeLessThan(10);
  } finally {
    await browser.close();
  }
});
