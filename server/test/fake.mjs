// In-memory fake of the herdr CLI for unit tests: run(args) records every call and answers like herdr's JSON output.
export function fakeHerdr() {
  const st = {
    spaces: [
      { workspace_id: "w2", label: "2 my-app", number: 1, focused: true },
      { workspace_id: "w3", label: "3 budget", number: 2, focused: false },
    ],
    panes: [
      { pane_id: "w2:p1", workspace_id: "w2", tab_id: "w2:t1", terminal_id: "t1", cwd: "/x/my-app", label: "w2:p1 my-app codex", focused: true },
      { pane_id: "w2:p2", workspace_id: "w2", tab_id: "w2:t2", terminal_id: "t2", cwd: "/x/my-app", label: "" },
      { pane_id: "w3:p1", workspace_id: "w3", tab_id: "w3:t1", terminal_id: "t3", cwd: "/x/budget", label: "any name" },
    ],
    tabs: [
      { tab_id: "w2:t1", workspace_id: "w2", label: "2 dev" },
      { tab_id: "w2:t2", workspace_id: "w2", label: "2 deploy" },
      { tab_id: "w3:t1", workspace_id: "w3", label: "3 budget" },
    ],
    agents: [{ pane_id: "w2:p1", agent: "codex", agent_status: "idle", agent_session: { value: "sess-1" } }],
    busy: {}, // pane_id -> foreground program name
    rects: {}, // pane_id -> { width, height }
    screen: "line one\nline two",
    startStatus: "idle",
    moveTo: null,
    calls: [],
  };
  const out = (result) => JSON.stringify({ id: "cli", result });
  const run = async (args) => {
    st.calls.push(args);
    const [a, b] = args;
    if (st.fail) throw new Error(st.fail);
    if (a === "workspace" && b === "list") return out({ workspaces: st.spaces });
    if (a === "pane" && b === "list") return out({ panes: st.panes });
    if (a === "tab" && b === "list") return out({ tabs: st.tabs });
    if (a === "agent" && b === "list") return out({ agents: st.agents });
    if (a === "pane" && b === "process-info") {
      const busy = st.busy[args[3]];
      return out({ process_info: { shell_pid: 1, foreground_process_group_id: busy ? 2 : 1, foreground_processes: [{ name: busy || "zsh" }] } });
    }
    if (a === "workspace" && b === "create") {
      st.spaces.push({ workspace_id: "w9", label: args[3], number: 9 });
      st.panes.push({ pane_id: "w9:p1", workspace_id: "w9", tab_id: "w9:t1", terminal_id: "t9", cwd: args[5], label: "" });
      return out({ workspace: { workspace_id: "w9" } });
    }
    if (a === "tab" && b === "create") {
      st.tabs.push({ tab_id: "w2:t9", workspace_id: args[3], label: args.includes("--label") ? args[args.indexOf("--label") + 1] : "" });
      st.panes.push({ pane_id: "w2:p8", workspace_id: args[3], tab_id: "w2:t9", terminal_id: "t8", cwd: args[5], label: "" });
      return out({ tab: { tab_id: "w2:t9" } });
    }
    if (a === "pane" && b === "split") {
      st.panes.push({ pane_id: "w2:p9", workspace_id: "w2", tab_id: "w2:t1", terminal_id: "t10", cwd: "/x/my-app", label: "" });
      return out({ pane: { pane_id: "w2:p9" } });
    }
    if (a === "pane" && b === "run") {
      st.agents.push({ pane_id: args[2], agent: args[3], agent_status: st.startStatus });
      return "";
    }
    if (a === "pane" && b === "read") return st.screen;
    if (a === "agent" && b === "read") return st.screen;
    if (a === "agent" && b === "send-keys") {
      const ag = st.agents.find((x) => x.pane_id === args[2]);
      if (ag && !st.stuck) ag.agent_status = "idle";
      return "";
    }
    if (a === "pane" && b === "layout") {
      const id = args[3];
      return out({ layout: { panes: [{ pane_id: id, rect: st.rects[id] || { width: 50, height: 20 } }] } });
    }
    if (a === "pane" && b === "resize") {
      const id = args[3], dir = args[5];
      const r = (st.rects[id] ||= { width: 50, height: 20 });
      // this fake pane sits on the left/top: moving the border right/down grows it
      if (dir === "right") r.width += 5; else if (dir === "left") r.width -= 5;
      else if (dir === "down") r.height += 2; else if (dir === "up") r.height -= 2;
      return "";
    }
    if (a === "pane" && b === "move") {
      const p = st.panes.find((x) => x.pane_id === args[2]);
      return out({ move_result: { changed: true, pane: st.moveTo || { pane_id: p.pane_id, workspace_id: p.workspace_id } } });
    }
    return "";
  };
  const did = (...head) => st.calls.filter((c) => head.every((x, i) => c[i] === x));
  return { run, st, did };
}
