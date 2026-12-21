// Shared helpers for the herdr control tools (layout, control, focus, needs).
// Every tool here talks to the herdr on THIS computer only, through an injected run(args, timeoutMs).

// Agents that space_open / pane_split / tab_open / agent_open may start. Only these fixed words are ever typed.
export const AGENTS = ["claude", "codex", "gemini", "agy"];

export const STATUS = { blocked: "waiting for approval/answer", working: "working", done: "done", idle: "idle", unknown: "unknown" };
export const PANE_RE = /^w[0-9a-z]+:p[0-9a-z]+$/i;
export const TAB_RE = /^w[0-9a-z]+:t[0-9a-z]+$/i;
// "pc:w1:p2" / "pc:w1" / "pc:w1:t2": a target on an extra machine (remotes). Control tools refuse these.
export const REMOTE_RE = /^[a-z][a-z0-9-]*:w[0-9a-z]+(:[pt][0-9a-z]+)?$/i;
export const LOCAL_ONLY = "This works only on the herdr of the computer running this server (not on extra machines).";

// Voice dictation adds spaces, dashes and case changes: compare loosely.
export const norm = (s) => String(s ?? "").normalize("NFC").toLowerCase().replace(/[\s\-_·.,]+/g, "");
export const squash = (s) => String(s ?? "").replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim();
export const firstLine = (e) => String(e?.message || e).split("\n")[0].slice(0, 200);

export function parseAgents(raw) {
  const s = String(raw);
  const i = s.indexOf("{");
  if (i < 0) throw new Error("herdr returned no JSON (is the herdr server running? try `herdr status`)");
  const res = JSON.parse(s.slice(i));
  if (res.error) throw new Error(res.error.message || "herdr agent list failed");
  return Array.isArray(res.result?.agents) ? res.result.agents : [];
}

export function parseResult(raw) {
  const s = String(raw);
  const i = s.indexOf("{");
  if (i < 0) throw new Error("herdr returned no JSON");
  const res = JSON.parse(s.slice(i));
  if (res.error) throw new Error(res.error.message || "herdr call failed");
  return res.result;
}

// "2C my-app" -> "my-app" (space labels may start with their own id)
export const spaceName = (w) => {
  const id = String(w.workspace_id).replace(/^w/i, "");
  const l = squash(w.label);
  return l.toLowerCase().startsWith(`${id.toLowerCase()} `) ? l.slice(id.length + 1) : l;
};

// Find spaces by id (w2, 2), full label, name without the id prefix, or (2+ chars) part of the label.
export function findSpaces(q, spaces) {
  const n = norm(q);
  if (!n) return [];
  const exact = spaces.filter((w) => norm(w.workspace_id) === n || norm(w.workspace_id) === `w${n}` || norm(w.label) === n || norm(spaceName(w)) === n);
  if (exact.length) return exact;
  return n.length >= 2 ? spaces.filter((w) => norm(w.label).includes(n)) : [];
}

// Find a tab inside one space: position ("2", "2nd", "2번") or label.
export function findTabs(q, mine) {
  const n = norm(q);
  const num = /^(\d+)(st|nd|rd|th|번째?|번)?(tab|탭)?$/.exec(n);
  if (num) return mine[Number(num[1]) - 1] ? [mine[Number(num[1]) - 1]] : [];
  const exact = mine.filter((t) => norm(t.label) === n || norm(t.tab_id) === n);
  if (exact.length) return exact;
  return n.length >= 2 ? mine.filter((t) => norm(t.label).includes(n)) : [];
}

export const spaceMenu = (list) => list.map((w) => `- ${squash(w.label)} (${w.workspace_id})`).join("\n");
export const tabMenu = (list) => list.map((t, i) => `- tab ${i + 1}: ${squash(t.label) || "(no name)"} (${t.tab_id})`).join("\n");

// Thin herdr readers over an injected run(args, timeoutMs).
export function herdrReader(run) {
  const json = async (args, ms = 5000) => parseResult(await run(args, ms));
  return {
    json,
    spaces: async () => (await json(["workspace", "list"])).workspaces || [],
    panes: async () => (await json(["pane", "list"])).panes || [],
    tabs: async () => (await json(["tab", "list"])).tabs || [],
    agents: async () => parseAgents(await run(["agent", "list"], 5000)),
    // null when the pane sits at its shell prompt, else the name of the program in the foreground.
    program: async (paneId) => {
      const i = (await json(["pane", "process-info", "--pane", paneId])).process_info || {};
      return i.foreground_process_group_id === i.shell_pid ? null : i.foreground_processes?.[0]?.name || "a program";
    },
  };
}

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
