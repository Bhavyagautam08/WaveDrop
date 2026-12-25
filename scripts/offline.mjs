import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Include the worker and audio worklet even if the first visit never opens Receive.
const files = (
  await readdir("dist", { recursive: true, withFileTypes: true })
).filter((f) => f.isFile() && f.name !== "sw.js");
const digest = createHash("sha256");
const urls = [];
for (const f of files) {
  const path = (f.parentPath + "/" + f.name).replaceAll("\\", "/");
  urls.push(path.slice("dist".length));
  digest.update(path).update(await readFile(path));
}
const worker = await readFile("scripts/worker.js", "utf8");
const name = "wavedrop-" + digest.update(worker).digest("hex").slice(0, 16);
await writeFile(
  "dist/sw.js",
  "const CACHE = " +
    JSON.stringify(name) +
    ", FILES = " +
    JSON.stringify(urls) +
    ";\n" +
    worker,
);
