export const SCHEMA_BUDGET = 4096;

// Charge for the entire declaration, including nested schema definitions. Dense JSON
// tends to use more tokens per byte than prose; this is an estimate, not billing.
export function estimateTokens({ name, description, parameters }) {
  return Math.ceil(Buffer.byteLength(JSON.stringify({ name, description, parameters })) / 3);
}

const stop = new Set("a an and are as at be by for from in is it mcp of on or that the this to tool tools with".split(" "));

function terms(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  // Fold simple English plurals (tabs → tab), but keep e.g. class, analysis, status.
  return new Set(words.filter(word => !stop.has(word)).map(word => word.replace(/^([a-z]{2,}[^siu])s$/, "$1")));
}

function rank(query, tools) {
  // A short MCP name or a spelling like "browser tabs" is more specific than
  // incidental mentions in other tools. Neither grants a budget exemption.
  const alias = query.toLowerCase().replace(/[\s-]+/g, "_");
  const named = tools.filter(tool => {
    const name = tool.name.toLowerCase().replaceAll("-", "_");
    return name === alias || name.endsWith(`__${alias}`);
  });
  if (named.length) return named;

  const words = [...terms(query)];
  if (!words.length) return [];
  const matches = [];
  for (const tool of tools) {
    // Never index schemas: a large API's parameter docs can mention almost anything.
    // Keep compound names searchable both intact and by camelCase component.
    const name = terms(`${tool.name} ${tool.name.replace(/([a-z0-9])([A-Z])/g, "$1 $2")}`);
    const description = terms(tool.description ?? "");
    const inName = words.filter(word => name.has(word)).length;
    const covered = words.filter(word => name.has(word) || description.has(word)).length;
    // One word must hit the name. For longer queries require at least two
    // distinct terms and half the query; description-only hits must cover it all.
    if (!inName && (words.length === 1 || covered < words.length)) continue;
    if (words.length > 1 && (covered < 2 || covered * 2 < words.length)) continue;
    matches.push({ tool, covered, inName });
  }
  return matches.sort((a, b) => b.covered - a.covered || b.inName - a.inName).map(match => match.tool);
}

export function selectTools(query, tools, limit = 8, budget = SCHEMA_BUDGET) {
  query = query.trim();
  const selected = [], skipped = [];
  if (!query || limit <= 0) return { selected, skipped };
  const exact = tools.find(tool => tool.name === query);
  if (exact) return { selected: [exact], skipped };

  for (const tool of rank(query, tools)) {
    const cost = estimateTokens(tool);
    if (cost > budget) {
      skipped.push(tool);
      continue;
    }
    budget -= cost;
    selected.push(tool);
    if (selected.length >= limit) break;
  }
  return { selected, skipped };
}
