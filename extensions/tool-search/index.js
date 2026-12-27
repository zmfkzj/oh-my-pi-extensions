import { createToolSearchExtension } from "@earendil-works/pi-coding-agent";
import { estimateTokens, SCHEMA_BUDGET, selectTools } from "./policy.js";

function report(selected, skipped, limit) {
  const loaded = selected.map(tool => tool.name);
  const lines = loaded.length
    ? [`Loaded ${loaded.length} tool${loaded.length === 1 ? "" : "s"}. They are available from your next call:`,
      ...selected.map(tool => `- ${tool.name}: ${tool.description.trim().split(/\r?\n/)[0].slice(0, 300)}`)]
    : ["No tools loaded."];
  if (skipped.length) {
    const names = skipped.slice(0, Math.min(limit, 8)).map(tool => `${tool.name} (~${estimateTokens(tool)})`);
    lines.push(`Over schema budget (~${SCHEMA_BUDGET} tokens); search one exact full name if needed: ${names.join(", ")}.`);
  } else if (!loaded.length) {
    lines.push("No new relevant matches. Try fewer keywords or an exact tool name.");
  }
  return { content: [{ type: "text", text: lines.join("\n") }], details: { loaded } };
}

// Run Pi's search against a read-only view. Keep its MCP schema checks, exposure
// rules and BM25 order for ties, but never activate a tool just to inspect it.
export default function toolSearch(pi) {
  return createToolSearchExtension()({
    getActiveTools: () => pi.getActiveTools(),
    getAllTools: () => pi.getAllTools(),
    setActiveTools() {},
    registerTool(native) {
      pi.registerTool({
        ...native,
        description: `${native.description}\nUse short, specific keywords or an exact tool name. Broad searches load only relevant tools within a schema budget.`,
        async execute(id, { query, limit = 8 }, ...rest) {
          if (!Number.isInteger(limit) || limit <= 0) throw new Error("limit must be a positive integer");
          // Apply the count limit after filtering, so weak or expensive hits don't crowd out smaller ones.
          const ranked = await native.execute(id, { query, limit: Number.MAX_SAFE_INTEGER }, ...rest);
          // Re-read after await: a sibling search may already have activated a match.
          const active = pi.getActiveTools();
          const catalog = new Map(pi.getAllTools().map(tool => [tool.name, tool]));
          const exact = catalog.get(query.trim());
          if (exact && active.includes(exact.name)) {
            return { content: [{ type: "text", text: `${exact.name} is already active.` }], details: { loaded: [] } };
          }
          const candidates = ranked.details.loaded.map(name => catalog.get(name)).filter(tool =>
            tool && (!exact || tool === exact) && !active.includes(tool.name));
          const { selected, skipped } = selectTools(query, candidates, limit);
          const result = report(selected, skipped, limit);
          if (selected.length) pi.setActiveTools([...active, ...result.details.loaded]);
          return result;
        },
      });
    },
  });
}
