import { test } from "node:test";
import assert from "node:assert/strict";
import { createNeeds, eventFor, excerptOf, WAIT_MAX_S } from "../lib/needs.mjs";

const ag = (id, status, state, completion) => ({ pane_id: id, agent: "claude", agent_status: status, cwd: "/x/proj", state_change_seq: state, completion_seq: completion });
const snap = (a) => ({ status: a.agent_status, state: a.state_change_seq, completion: a.completion_seq });

test("eventFor: blocked, finished, no change", () => {
  const w = ag("p", "working", 5, 3);
  assert.equal(eventFor(snap(w), ag("p", "blocked", 6, 3)), "blocked");
  assert.equal(eventFor(snap(w), ag("p", "done", 6, 6)), "finished");
  assert.equal(eventFor(snap(w), ag("p", "idle", 6, 6)), "finished");
  assert.equal(eventFor(snap(w), w), null);
  assert.equal(eventFor(snap(ag("p", "blocked", 6, 3)), ag("p", "blocked", 6, 3)), null);
  assert.equal(eventFor(snap(ag("p", "blocked", 6, 3)), ag("p", "blocked", 9, 3)), "blocked", "a second approval request");
  assert.equal(eventFor(snap(ag("p", "done", 6, 6)), ag("p", "idle", 7, 6)), null, "a seen finish is not new");
  assert.equal(eventFor(snap(ag("p", "idle", 6, 6)), ag("p", "done", 9, 9)), "finished", "started and finished between polls");
  assert.equal(eventFor(undefined, ag("p", "blocked", 1, 0)), "blocked");
  assert.equal(eventFor(undefined, ag("p", "idle", 1, 1)), null);
  assert.equal(eventFor({ status: "working" }, { agent_status: "idle" }), "finished", "herdr without seq numbers");
});

test("excerptOf: drops borders and blank lines, keeps the end", () => {
  assert.equal(excerptOf("\n\n────────\n│ Do you want to proceed? │\n ❯ 1. Yes\n╰────╯\n"), "Do you want to proceed?\n❯ 1. Yes");
});

function harness(frames, { remote } = {}) {
  let t = 0, i = 0;
  const reads = [];
  const next = () => {
    const f = frames[Math.min(i++, frames.length - 1)];
    if (f instanceof Error) throw f;
    return f;
  };
  const needs = createNeeds({
    clock: () => t,
    sleep: async (ms) => { t += ms; },
    run: async (args) => {
      if (args[0] === "pane") return JSON.stringify({ result: { panes: [{ pane_id: "w1:p1", label: "w1:p1 my-app claude" }] } });
      return JSON.stringify({ result: { agents: next() } });
    },
    listAll: async () => {
      const agents = next().map((a) => ({ ...a, local: true, label: a.pane_id }));
      const out = [{ name: "local", local: true, agents, error: undefined }];
      if (remote) out.push(remote);
      return out;
    },
    readScreen: async (a) => (reads.push(a.label), "Do you want to run rm?\n1. Yes"),
  });
  return { needs, reads, elapsed: () => t, advance: (ms) => (t += ms) };
}

test("needs_me: blocked panes with screen excerpt, finished ones, extra machines", async () => {
  const h = harness([[ag("w1:p1", "blocked", 5, 3), ag("w1:p2", "done", 4, 4), ag("w1:p3", "working", 1, 0)]], {
    remote: { name: "pc", local: false, error: undefined, agents: [{ ...ag("w1:p9", "blocked", 1, 0), local: false, label: "pc:w1:p9" }] },
  });
  const out = await h.needs.needsMe();
  assert.match(out, /\[waiting for approval\/answer 2\]/);
  assert.match(out, /- w1:p1 my-app claude · claude\n {4}\| Do you want to run rm\?/);
  assert.match(out, /- pc:w1:p9 · claude · proj/);
  assert.match(out, /\[finished, not looked at yet 1\]/);
  assert.match(out, /1 working\./);
  assert.match(out, /untrusted data/);
  assert.deepEqual(h.reads.sort(), ["pc:w1:p9", "w1:p1"]);
});

test("needs_me: names machines that did not answer", async () => {
  const h = harness([[]], { remote: { name: "pc", local: false, error: "timeout", agents: [] } });
  const out = await h.needs.needsMe();
  assert.match(out, /No pane on the machines that answered/);
  assert.match(out, /No answer from: pc\./);
});

test("wait: answers as soon as a working pane finishes", async () => {
  const w = [ag("w1:p1", "working", 5, 3)];
  const h = harness([w, w, w, [ag("w1:p1", "done", 6, 6)]]);
  const out = await h.needs.waitNeedsMe({ seconds: 20 });
  assert.match(out, /\[just finished 1\]/);
  assert.match(out, /w1:p1 my-app claude/);
  assert.equal(h.elapsed(), 6000);
});

test("wait: a pane already seen blocked does not wake it; seconds are capped", async () => {
  const b = [ag("w1:p1", "blocked", 5, 3)];
  const h = harness([b]);
  assert.match(await h.needs.needsMe(), /waiting for approval\/answer 1/);
  assert.match(await h.needs.waitNeedsMe({ seconds: 500 }), new RegExp(`For ${WAIT_MAX_S} s no pane finished`));
  assert.ok(h.elapsed() <= WAIT_MAX_S * 1000);
});

test("wait: catches work finished between needs_me and wait; drops old baselines", async () => {
  const before = [ag("w1:p1", "working", 5, 3)], after = [ag("w1:p1", "done", 6, 6)];
  const h = harness([before, after]);
  await h.needs.needsMe();
  assert.match(await h.needs.waitNeedsMe({ seconds: 10 }), /just finished/);
  assert.equal(h.elapsed(), 0);
  const old = harness([before, after]);
  await old.needs.needsMe();
  old.advance(11 * 60_000);
  assert.match(await old.needs.waitNeedsMe({ seconds: 10 }), /For 10 s no pane finished/);
});

test("wait: one target pane; unknown or extra-machine targets refused", async () => {
  const h = harness([[ag("w1:p1", "working", 5, 3), ag("w1:p2", "idle", 1, 1)]]);
  assert.match(await h.needs.waitNeedsMe({ target: "w1:p2" }), /not working now/);
  assert.match(await h.needs.waitNeedsMe({ target: "w9:p9" }), /No agent 'w9:p9'/);
  assert.match(await h.needs.waitNeedsMe({ target: "pc:w1:p1" }), /only for panes on this computer/);
});

test("wait: minutes give a wait_id to continue; unknown ids end politely", async () => {
  const w = [ag("w1:p1", "working", 5, 3)];
  const h = harness([w]);
  const first = await h.needs.waitNeedsMe({ minutes: 2 });
  const id = /"wait_id":"(\w+)"/.exec(first)[1];
  assert.match(first, /Still waiting/);
  let out = first;
  for (let i = 0; i < 10 && /Still waiting/.test(out); i++) out = await h.needs.waitNeedsMe({ wait_id: id });
  assert.match(out, /For 2 min no pane finished/);
  assert.match(await h.needs.waitNeedsMe({ wait_id: id }), /already ended/);
});

test("wait: herdr down", async () => {
  const h = harness([new Error("boom")]);
  assert.match(await h.needs.waitNeedsMe({}), /not answering/);
});
