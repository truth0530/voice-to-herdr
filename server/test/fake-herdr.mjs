#!/usr/bin/env node
// Fake herdr executable for server tests. State lives in $FAKE_DIR/state.json; every argv is appended to calls.jsonl.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.env.FAKE_DIR;
if (!dir) process.exit(0); // `node --test` also loads this file directly: nothing to do then
const args = process.argv.slice(2);
appendFileSync(join(dir, "calls.jsonl"), JSON.stringify(args) + "\n");
const file = join(dir, "state.json");
const st = JSON.parse(readFileSync(file, "utf8"));
const out = (result) => console.log(JSON.stringify({ id: "cli", result }));
const save = () => writeFileSync(file, JSON.stringify(st));
const [a, b] = args;

if (a === "agent" && b === "list") out({ agents: st.agents });
else if (a === "workspace" && b === "list") out({ workspaces: st.spaces });
else if (a === "pane" && b === "list") out({ panes: st.panes });
else if (a === "tab" && b === "list") out({ tabs: st.tabs });
else if (a === "pane" && b === "process-info") out({ process_info: { shell_pid: 1, foreground_process_group_id: 1, foreground_processes: [{ name: "zsh" }] } });
else if (a === "pane" && b === "split") {
  st.panes.push({ pane_id: "w2:p9", workspace_id: "w2", tab_id: "w2:t1", terminal_id: "t9", cwd: "/x", label: "" });
  save();
  out({ pane: { pane_id: "w2:p9" } });
} else if (a === "pane" && b === "close") {
  st.panes = st.panes.filter((p) => p.pane_id !== args[2]);
  save();
  out({ type: "ok" });
} else if (a === "agent" && b === "read") console.log("SCREEN of " + args[2]);
else if (a === "pane" && b === "read") console.log("PANE SCREEN of " + args[2]);
else out({ type: "ok" });
