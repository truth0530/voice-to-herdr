import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLayout } from "../lib/layout.mjs";
import { findSpaces, findTabs, spaceName } from "../lib/common.mjs";
import { fakeHerdr } from "./fake.mjs";

function setup() {
  const root = mkdtempSync(join(tmpdir(), "v2h-layout-"));
  for (const d of ["budget", "my-app", "my-app_public", "photo"]) mkdirSync(join(root, d));
  const f = fakeHerdr();
  const logs = [];
  let t = 1_000_000;
  const l = createLayout({ run: f.run, projectsDir: root, log: (e) => logs.push(e), now: () => t, pollMs: 5, startWaitMs: 200 });
  return { l, ...f, root, logs, later: (ms) => (t += ms) };
}
const codeOf = (s) => /Confirmation code: (\w+)/.exec(s)[1];

test("space names: strip the id prefix, match loosely", () => {
  const s = [{ workspace_id: "w2", label: "2 my-app" }, { workspace_id: "w3", label: "3 budget" }];
  assert.equal(spaceName(s[0]), "my-app");
  assert.equal(findSpaces("W2", s)[0].workspace_id, "w2");
  assert.equal(findSpaces("my app", s)[0].workspace_id, "w2");
  assert.equal(findSpaces("Budget", s)[0].workspace_id, "w3");
  assert.equal(findSpaces("nothing", s).length, 0);
  assert.equal(findSpaces("", s).length, 0);
  const tabs = [{ tab_id: "w2:t1", label: "2 dev" }, { tab_id: "w2:t2", label: "2 deploy" }];
  assert.equal(findTabs("2nd", tabs)[0].tab_id, "w2:t2");
  assert.equal(findTabs("2번째", tabs)[0].tab_id, "w2:t2");
  assert.equal(findTabs("deploy", tabs)[0].tab_id, "w2:t2");
});

test("space_open: creates, renames with the id prefix, labels the first pane", async () => {
  const { l, did, root } = setup();
  assert.match(await l.openSpace({ name: "photo work", folder: "photo" }), /Opened the space 'photo work' \(w9:p1, folder photo\)/);
  assert.deepEqual(did("workspace", "create")[0], ["workspace", "create", "--label", "photo work", "--cwd", join(root, "photo"), "--no-focus"]);
  assert.deepEqual(did("workspace", "rename")[0], ["workspace", "rename", "w9", "9 photo work"]);
  assert.deepEqual(did("pane", "rename")[0], ["pane", "rename", "w9:p1", "w9:p1 photo work"]);
  assert.equal(did("pane", "run").length, 0);
});

test("space_open: no folder given -> projectsDir", async () => {
  const { l, did, root } = setup();
  await l.openSpace({ name: "scratch" });
  assert.equal(did("workspace", "create")[0][5], root);
});

test("space_open: refuses duplicates, unknown or ambiguous folders, empty names", async () => {
  const { l, did } = setup();
  assert.match(await l.openSpace({ name: "budget" }), /already exists/);
  assert.match(await l.openSpace({ name: "new", folder: "no-such-folder" }), /No folder 'no-such-folder'/);
  assert.match(await l.openSpace({ name: "new", folder: "my" }), /2 folders match/);
  assert.match(await l.openSpace({ name: "  " }), /Say the name/);
  assert.equal(did("workspace", "create").length, 0);
});

test("pane_split: splits, labels and starts the agent", async () => {
  const { l, did } = setup();
  assert.match(await l.split({ target: "w2:p1", direction: "down", agent: "claude" }), /Split w2:p1 downward. The new pane is w2:p9. claude is up/);
  assert.deepEqual(did("pane", "split")[0], ["pane", "split", "w2:p1", "--direction", "down", "--cwd", "/x/my-app", "--no-focus"]);
  assert.deepEqual(did("pane", "rename")[0], ["pane", "rename", "w2:p9", "w2:p9 my-app claude"]);
  assert.deepEqual(did("pane", "run"), [["pane", "run", "w2:p9", "claude"]]);
});

test("pane_split: only the fixed agent words are ever typed", async () => {
  const { l, st } = setup();
  assert.match(await l.split({ target: "w2:p1", agent: "rm -rf ~" }), /agent must be one of/);
  assert.equal(st.calls.length, 0);
});

test("pane_split: reports an agent stuck at its start-up question", async () => {
  const { l, st } = setup();
  st.startStatus = "blocked";
  assert.match(await l.split({ target: "my-app", agent: "codex" }), /start-up question/);
});

test("pane_split: refuses extra-machine targets", async () => {
  const { l, st } = setup();
  assert.match(await l.split({ target: "pc:w1:p2" }), /only on the herdr of the computer/);
  assert.equal(st.calls.length, 0);
});

test("tab_open: label gets the space number, first pane gets a coordinate name", async () => {
  const { l, did } = setup();
  assert.match(await l.openTab({ target: "my-app", name: "billing", agent: "codex" }), /Added the tab 'billing' to the space 'my-app' \(w2:t9, first pane w2:p8\). codex is up/);
  assert.deepEqual(did("tab", "create")[0], ["tab", "create", "--workspace", "w2", "--cwd", "/x/my-app", "--no-focus", "--label", "2 billing"]);
  assert.deepEqual(did("pane", "rename")[0], ["pane", "rename", "w2:p8", "w2:p8 my-app codex"]);
});

test("tab_open: unknown space -> nothing made", async () => {
  const { l, did } = setup();
  assert.match(await l.openTab({ target: "nowhere" }), /No space 'nowhere', so no tab was made/);
  assert.equal(did("tab", "create").length, 0);
});

test("pane_label: names only panes without a coordinate; a note renames", async () => {
  const { l, st, did } = setup();
  const out = await l.label({ target: "my-app" });
  assert.match(out, /- w2:p2 my-app/);
  assert.match(out, /left as is: w2:p1/);
  assert.equal(did("pane", "rename").length, 1);
  assert.match(await l.label({ target: "w2:p1", note: "ux check" }), /w2:p1 my-app codex ux check/);
  st.panes[0].label = "w2:p1 my-app codex ux check";
  await l.label({ target: "w2:p1", note: "deploy" });
  assert.deepEqual(did("pane", "rename").at(-1), ["pane", "rename", "w2:p1", "w2:p1 my-app codex deploy"]);
});

test("close_check: closes nothing and describes what is inside", async () => {
  const { l, st, did } = setup();
  st.agents[0].agent_status = "working";
  const out = await l.closeCheck("my-app");
  assert.match(out, /closes all 2 pane\(s\)/);
  assert.match(out, /codex, working/);
  assert.match(out, /Warning: 1 pane\(s\) working/);
  assert.match(out, /Confirmation code: \w{6}/);
  assert.equal(did("workspace", "close").length + did("pane", "close").length, 0);
});

test("close_run: not in the same turn as the check; then closes once", async () => {
  const { l, did, later } = setup();
  const code = codeOf(await l.closeCheck("w2:p2"));
  assert.match(await l.closeRun(code), /right after close_check/);
  assert.equal(did("pane", "close").length, 0);
  later(4000);
  assert.match(await l.closeRun(code), /Closed the pane w2:p2/);
  assert.deepEqual(did("pane", "close"), [["pane", "close", "w2:p2"]]);
});

test("close_run: code is single-use and expires after 5 minutes", async () => {
  const { l, did, later } = setup();
  assert.match(await l.closeRun("abcdef"), /unknown or expired/);
  let code = codeOf(await l.closeCheck("w2:p2"));
  later(6 * 60_000);
  assert.match(await l.closeRun(code), /unknown or expired/);
  code = codeOf(await l.closeCheck("w2:p2"));
  later(4000);
  await l.closeRun(code);
  assert.match(await l.closeRun(code), /unknown or expired/);
  assert.equal(did("pane", "close").length, 1);
});

test("close_run: refuses when work started after the check", async () => {
  const { l, st, did, later } = setup();
  const code = codeOf(await l.closeCheck("w2:p1"));
  later(4000);
  st.agents[0].agent_status = "working";
  assert.match(await l.closeRun(code), /changed after the check/);
  assert.equal(did("pane", "close").length, 0);
});

test("close_run: refuses when a pane was added to the space after the check", async () => {
  const { l, st, did, later } = setup();
  const code = codeOf(await l.closeCheck("my-app"));
  later(4000);
  st.panes.push({ pane_id: "w2:p3", workspace_id: "w2", tab_id: "w2:t1", terminal_id: "t4", cwd: "/x", label: "" });
  assert.match(await l.closeRun(code), /changed after the check/);
  assert.equal(did("workspace", "close").length, 0);
});

test("close_check: mentions programs running without an agent, and last-pane closes", async () => {
  const { l, st } = setup();
  st.busy["w2:p2"] = "node";
  assert.match(await l.closeCheck("w2:p2"), /running node[\s\S]*Warning/);
  assert.match(await l.closeCheck("w3:p1"), /last pane of the space '3 budget', so the space closes too/);
});

test("close_run: logs conversation ids before closing", async () => {
  const { l, logs, later } = setup();
  const code = codeOf(await l.closeCheck("my-app"));
  later(4000);
  assert.match(await l.closeRun(code), /1 conversation id/);
  assert.equal(logs.at(-1).items.find((i) => i.pane === "w2:p1").session, "sess-1");
});

test("close_check: vague, empty or extra-machine targets get no code", async () => {
  const { l } = setup();
  for (const t of ["", "no such space", "pc:w4:p4", "pc:w1"]) assert.doesNotMatch(await l.closeCheck(t), /Confirmation code:/);
});

test("close tab: by name, position or id; only that tab", async () => {
  const { l, did, later } = setup();
  assert.match(await l.closeCheck("my-app", "2nd"), /w2:t2/);
  assert.match(await l.closeCheck("w2:t1"), /w2:t1/);
  const out = await l.closeCheck("my-app", "deploy");
  assert.match(out, /Closing the tab '2 deploy' \(w2:t2\) of the space '2 my-app' closes 1 pane/);
  assert.doesNotMatch(out, /w2:p1/);
  later(4000);
  assert.match(await l.closeRun(codeOf(out)), /Closed the tab '2 deploy'/);
  assert.deepEqual(did("tab", "close"), [["tab", "close", "w2:t2"]]);
  assert.equal(did("workspace", "close").length, 0);
});

test("close tab: unknown or vague tab asks back instead of falling back to the space", async () => {
  const { l } = setup();
  for (const tab of ["no tab", "9"]) {
    const out = await l.closeCheck("my-app", tab);
    assert.match(out, /Ask the user which tab/);
    assert.doesNotMatch(out, /Confirmation code:/);
  }
  assert.match(await l.closeCheck("budget", "1"), /last tab, so the space closes too/);
});
