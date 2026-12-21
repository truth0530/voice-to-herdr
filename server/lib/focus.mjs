// Switch what the herdr window on this computer shows: a space, a tab or a pane.
// herdr's workspace/tab/agent focus moves the attached client view too. Nothing is sent to any agent.
import { LOCAL_ONLY, REMOTE_RE, firstLine, herdrReader, norm, parseAgents, squash } from "./common.mjs";

export function createFocus({ run }) {
  const h = herdrReader(run);
  const menu = (spaces) => spaces.map((w) => `- ${squash(w.label)} (${w.workspace_id}, #${w.number})${w.focused ? " <- on screen now" : ""}`).join("\n");

  // Spaces by id (w2, 2), list position (8, #8, 8번) or part of the name.
  function findSpaces(q, spaces) {
    const n = norm(q).replace(/^#/, "");
    const exact = spaces.filter((w) => norm(w.workspace_id) === n || norm(w.workspace_id) === `w${n}` || norm(w.label) === n);
    if (exact.length) return exact;
    const num = /^(\d+)(번째?|번)?$/.exec(n);
    if (num) return spaces.filter((w) => w.number === Number(num[1]));
    return n.length >= 2 ? spaces.filter((w) => norm(w.label).includes(n)) : [];
  }

  async function toPane(paneId) {
    const pane = (await h.panes()).find((p) => p.pane_id.toLowerCase() === paneId.toLowerCase());
    if (!pane) return `No pane ${paneId} on this computer's herdr. The view was not moved.`;
    const agents = parseAgents(await run(["agent", "list"], 3000));
    if (agents.some((a) => a.pane_id === pane.pane_id)) {
      await run(["agent", "focus", pane.pane_id], 3000);
      return `Now showing the pane ${squash(pane.label) || pane.pane_id}.`;
    }
    await run(["tab", "focus", pane.tab_id], 3000);
    return `That pane has no agent, so the view moved to its tab (${pane.tab_id}).`;
  }

  async function focus(target) {
    const wanted = squash(target);
    try {
      if (REMOTE_RE.test(wanted)) return LOCAL_ONLY;
      if (/^w[0-9a-z]+:p[0-9a-z]+$/i.test(wanted)) return await toPane(wanted);
      if (/^w[0-9a-z]+:t[0-9a-z]+$/i.test(wanted)) {
        await run(["tab", "focus", wanted], 3000);
        return `Now showing the tab ${wanted}.`;
      }
      const spaces = await h.spaces();
      if (!wanted) return `Spaces (the view was not moved):\n${menu(spaces)}`;
      const found = findSpaces(wanted, spaces);
      if (!found.length) return `No space '${wanted}', so the view was not moved. Pick one below and call again (speech recognition may have spelled it differently).\n${menu(spaces)}`;
      if (found.length > 1) return `${found.length} spaces match '${wanted}', so the view was not moved. Ask the user which one.\n${menu(found)}`;
      await run(["workspace", "focus", found[0].workspace_id], 3000);
      return `Now showing the space '${squash(found[0].label)}'.`;
    } catch (e) {
      return `Could not move the view: ${firstLine(e)}`;
    }
  }

  return { focus };
}
