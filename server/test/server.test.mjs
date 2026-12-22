// End-to-end: start the real server.mjs with a fake herdr executable and call it over HTTP like claude.ai does.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const IS_WIN = process.platform === "win32"; // the fake herdr is a #! script: POSIX only
const SERVER = fileURLToPath(new URL("../server.mjs", import.meta.url));
const FAKE = fileURLToPath(new URL("./fake-herdr.mjs", import.meta.url));
const TOKEN = "t".repeat(40);
const TOOLS = [
  "standup", "read_agent", "prompt_agent",
  "needs_me", "wait_needs_me", "space_map", "pane_screen",
  "show_space", "space_open", "pane_split", "tab_open", "pane_label", "herdr_rename", "pane_arrange",
  "agent_stop", "agent_open", "close_check", "close_run",
];
const OFF = "Changing herdr is turned off (config allowPrompt=false). Read-only mode.";

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startServer(allowPrompt, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), "v2h-server-"));
  writeFileSync(join(dir, "calls.jsonl"), "");
  writeFileSync(join(dir, "state.json"), JSON.stringify({
    spaces: [{ workspace_id: "w2", label: "2 my-app", number: 1 }],
    tabs: [{ tab_id: "w2:t1", workspace_id: "w2", label: "2 dev" }],
    panes: [
      { pane_id: "w2:p1", workspace_id: "w2", tab_id: "w2:t1", terminal_id: "t1", cwd: "/x", label: "w2:p1 my-app claude", focused: true },
      { pane_id: "w2:p2", workspace_id: "w2", tab_id: "w2:t1", terminal_id: "t2", cwd: "/x", label: "" },
    ],
    agents: [{ pane_id: "w2:p1", agent: "claude", agent_status: "blocked", cwd: "/x", state_change_seq: 1, completion_seq: 0 }],
  }));
  chmodSync(FAKE, 0o755);
  const port = await freePort();
  const config = join(dir, "config.json");
  writeFileSync(config, JSON.stringify({ token: TOKEN, port, allowPrompt, herdrPath: FAKE, remotes: [], ...extra }));
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, VOICE_TO_HERDR_CONFIG: config, FAKE_DIR: dir }, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`server did not start: ${log}`)), 8000);
    child.stdout.on("data", (d) => { log += d; if (/voice-to-herdr on/.test(log)) { clearTimeout(t); resolve(); } });
    child.stderr.on("data", (d) => (log += d));
  });
  let id = 0;
  const rpc = async (method, params = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}/mcp/${TOKEN}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    const body = await r.text();
    // JSON, or Server-Sent Events: take the last data: line (same as check.mjs)
    const sse = body.split(/\r?\n/).filter((l) => l.startsWith("data:"));
    const json = JSON.parse(sse.length ? sse[sse.length - 1].slice(5) : body);
    if (json.error) throw new Error(json.error.message);
    return json.result;
  };
  await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  const call = async (name, args = {}) => (await rpc("tools/call", { name, arguments: args })).content[0].text;
  const calls = () => readFileSync(join(dir, "calls.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return { child, rpc, call, calls, log: () => log };
}

let ro, rw;
before(async () => {
  if (IS_WIN) return;
  [ro, rw] = await Promise.all([startServer(false), startServer(true)]);
});
after(() => {
  for (const s of [ro, rw]) if (s) { s.child.stdout.destroy(); s.child.stderr.destroy(); s.child.kill("SIGKILL"); }
});

test("tools/list has every tool, read-only mode included", { skip: IS_WIN }, async () => {
  for (const s of [ro, rw]) {
    const names = (await s.rpc("tools/list")).tools.map((t) => t.name);
    assert.deepEqual([...names].sort(), [...TOOLS].sort());
  }
  assert.match(ro.log(), /allowPrompt=false/);
  assert.match(rw.log(), /allowPrompt=true/);
});

test("markPromptAgentNonDestructive changes only prompt_agent's destructiveHint, and only for an exact true", { skip: IS_WIN }, async () => {
  const hints = async (s) => Object.fromEntries((await s.rpc("tools/list")).tools.map((t) => [t.name, t.annotations]));
  const base = await hints(rw);
  assert.deepEqual(base.prompt_agent, { readOnlyHint: false, destructiveHint: true, openWorldHint: false });
  const started = await Promise.all([startServer(true, { markPromptAgentNonDestructive: true }), startServer(true, { markPromptAgentNonDestructive: "true" })]);
  try {
    const [on, str] = await Promise.all(started.map(hints));
    assert.deepEqual(on, { ...base, prompt_agent: { ...base.prompt_agent, destructiveHint: false } });
    for (const n of ["close_run", "agent_stop"]) assert.equal(on[n].destructiveHint, true, n);
    assert.deepEqual(str, base);
    assert.match(started[0].log(), /markPromptAgentNonDestructive=true/);
  } finally {
    for (const s of started) { s.child.stdout.destroy(); s.child.stderr.destroy(); s.child.kill("SIGKILL"); }
  }
});

test("allowPrompt=false: every control tool refuses and sends nothing to herdr", { skip: IS_WIN }, async () => {
  const before = ro.calls().length;
  const args = {
    show_space: { target: "my-app" }, space_open: { name: "x" }, pane_split: { target: "w2:p1" }, tab_open: { target: "my-app" },
    pane_label: { target: "my-app" }, herdr_rename: { target: "my-app", name: "y" }, pane_arrange: { action: "zoom", target: "w2:p1" },
    agent_stop: { target: "w2:p1" }, agent_open: { target: "w2:p2", agent: "claude" }, close_check: { target: "w2:p2" }, close_run: { code: "abc" },
  };
  for (const [name, a] of Object.entries(args)) assert.equal(await ro.call(name, a), OFF, name);
  assert.equal(ro.calls().length, before);
  assert.match(await ro.call("prompt_agent", { target: "w2:p1", text: "hi" }), /Sending prompts is turned off/);
});

test("read tools work in read-only mode", { skip: IS_WIN }, async () => {
  assert.match(await ro.call("space_map", { target: "my-app" }), /- w2:p2 · no agent/);
  assert.match(await ro.call("pane_screen", { target: "w2:p2" }), /PANE SCREEN of w2:p2/);
  assert.match(await ro.call("needs_me"), /\[waiting for approval\/answer 1\]\n- w2:p1 my-app claude · claude\n {4}\| SCREEN of w2:p1/);
});

test("allowPrompt=true: pane_split sends the right herdr arguments", { skip: IS_WIN }, async () => {
  assert.match(await rw.call("pane_split", { target: "w2:p1", direction: "down" }), /The new pane is w2:p9/);
  const c = rw.calls();
  assert.ok(c.some((x) => x.join(" ") === "pane split w2:p1 --direction down --cwd /x --no-focus"));
  assert.ok(c.some((x) => x.join(" ") === "pane rename w2:p9 w2:p9 my-app"));
});

test("blocked panes never get keys: agent_stop refuses", { skip: IS_WIN }, async () => {
  assert.match(await rw.call("agent_stop", { target: "w2:p1" }), /No stop key was sent/);
  assert.ok(!rw.calls().some((x) => x[1] === "send-keys"));
});

test("close is two steps across separate requests", { skip: IS_WIN }, async () => {
  const check = await rw.call("close_check", { target: "w2:p2" });
  const code = /Confirmation code: (\w+)/.exec(check)[1];
  assert.match(await rw.call("close_run", { code }), /right after close_check/);
  assert.ok(!rw.calls().some((x) => x[1] === "close"));
  await new Promise((r) => setTimeout(r, 3100));
  assert.match(await rw.call("close_run", { code }), /Closed the pane w2:p2/);
  assert.ok(rw.calls().some((x) => x.join(" ") === "pane close w2:p2"));
  assert.match(await rw.call("close_run", { code }), /unknown or expired/);
});
