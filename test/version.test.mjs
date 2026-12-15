import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { run } from "../src/cli/main.mjs";
import { isNewer } from "../src/cli/version.mjs";
import { freePort, tmpDir } from "./helpers/env.mjs";

const VERSION = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const cleanup = [];
after(async () => {
  for (const f of cleanup.reverse()) await f();
});

test("isNewer: releases by number; prereleases and junk never count", () => {
  assert.equal(isNewer("0.3.0", "0.2.1"), true);
  assert.equal(isNewer("0.10.0", "0.9.9"), true);
  assert.equal(isNewer("1.0.0", "0.99.99"), true);
  assert.equal(isNewer("0.2.1", "0.2.1"), false);
  assert.equal(isNewer("0.2.0", "0.2.1"), false);
  assert.equal(isNewer("0.3.0-beta.1", "0.2.1"), false);
  assert.equal(isNewer(undefined, "0.2.1"), false);
  assert.equal(isNewer("0.3.0", "dev"), false);
});

test("an older server on the folder's port is stopped and replaced by this version", async () => {
  const dir = path.join(tmpDir(), "c");
  fs.mkdirSync(dir, { recursive: true });
  const port = await freePort();
  const env = { ...process.env, WORKBENCH_DIR: dir, WORKBENCH_PORT: String(port) };
  cleanup.push(() => run(["stop"], { env }));
  // Plays a running workbench 0.0.1 for this folder; it leaves when asked to.
  let stopped = false;
  const old = http.createServer((req, res) => {
    if (req.url === "/api/info") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ app: "workbench", version: "0.0.1", dir: fs.realpathSync(dir), port, browsers: 0 }));
    }
    if (req.url === "/api/shutdown" && req.method === "POST") {
      stopped = true;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ stopped: true }));
      old.close();
      return old.closeAllConnections();
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => old.listen(port, "127.0.0.1", r));
  const r = await run(["serve"], { env });
  assert.equal(r.code, 0, r.stdout);
  assert.equal(stopped, true, "asked the old server to stop");
  const info = await (await fetch(`http://127.0.0.1:${port}/api/info`)).json();
  assert.equal(info.version, VERSION);
});

test("a server the same version or newer is left running", async () => {
  const env = { ...process.env, WORKBENCH_DIR: path.join(tmpDir(), "c"), WORKBENCH_PORT: String(await freePort()) };
  cleanup.push(() => run(["stop"], { env }));
  await run(["serve"], { env });
  const pid = (await (await fetch(`http://127.0.0.1:${env.WORKBENCH_PORT}/api/info`)).json()).pid;
  await run(["serve"], { env });
  assert.equal((await (await fetch(`http://127.0.0.1:${env.WORKBENCH_PORT}/api/info`)).json()).pid, pid);
});
