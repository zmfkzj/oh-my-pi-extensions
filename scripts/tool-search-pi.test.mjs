import assert from "node:assert/strict";
import test from "node:test";
import { findPi, manifestExtensions, startPiSession } from "./pi-harness.mjs";

const found = findPi();
const entry = manifestExtensions(path => path.includes("/tool-search/"));
const notification = "notification scheduled reminder notify on background task completion to current chat Pi session";
const large = "mcp__studio__music_export";
function fixtures(pi) {
  function add(name, description, size = 0, exposure = "deferred", property = "input") {
    pi.registerTool({ name, label: name, description, exposure, defaultActive: false,
      parameters: { type: "object", properties: { [property]: { type: "string", description: notification + "x".repeat(size) } } },
      execute: async () => ({ content: [{ type: "text", text: "ok" }], details: {} }),
    });
  }
  add("mcp__studio__update_widget", "Restyle a chat widget.");
  add(large, "Export music.", 18000);
  add("music_list", "List music.", 7000, "codemode");
  add("music_preview", "Preview music.", 7000);
  add("music_invalid", "Invalid schema", 0, "codemode", "$invalid");
  add("music_hidden", "Hidden", 0, "hidden");
  add("music_direct", "Inactive direct tool", 0, "direct");
  add("mcp__computer_use__dispatch", "Act on a desktop.");
  add("mcp__computer_use__help", "Show action help.");
}

async function run(t, steps, guarded = true) {
  const h = await startPiSession(found, {
    extensionPaths: guarded ? entry : [], extensionFactories: [fixtures], settings: { defaultTools: ["+tool_search"] },
    steps: ai => [...steps.map(args => ai.fauxAssistantMessage([args].flat().map(arg =>
      ai.fauxToolCall("tool_search", typeof arg === "string" ? { query: arg } : arg)), { stopReason: "toolUse" })),
      ai.fauxAssistantMessage("done")],
  });
  t.after(() => h.dispose());
  await h.session.prompt("Find tools");
  assert.deepEqual(h.errors, []);
  assert.equal(h.requests.length, steps.length + 1);
  const results = h.session.messages.filter(message => message.role === "toolResult");
  const declarations = h.requests.map(request => request.tools.map(tool => tool.name));
  assert.equal(declarations[0].filter(name => name === "tool_search").length, 1);
  return { results, declarations, messages: h.requests.at(-1).messages };
}

test("unfiltered Pi matches schema prose on the notification query", async t => {
  const { results } = await run(t, [notification], false);
  assert.ok(results[0].details.loaded.includes(large));
});

test("guard rejects incidental hits before any declaration and keeps Pi's exposure and schema checks", async t => {
  const { results, declarations, messages } = await run(t, [notification, "music_invalid", "music_hidden", "music_direct"]);
  for (const result of results) {
    assert.equal(result.isError, false);
    assert.deepEqual(result.details.loaded, []);
  }
  for (const names of declarations) assert.deepEqual(names, declarations[0]);
  assert.equal(messages.filter(message => message.role === "system" && message.toolsAdded?.length).length, 1);
});

test("collective budget, skipped names, exact opt-in and parallel searches preserve the loadout", async t => {
  const { results, declarations } = await run(t, ["music", [large, "computer_use"], large]);
  const [first, explicit, gui, repeat] = results;
  assert.equal(first.details.loaded.length, 1);
  assert.ok(["music_list", "music_preview"].includes(first.details.loaded[0]));
  assert.match(first.content[0].text, /Over schema budget.*mcp__studio__music_export/);
  assert.deepEqual(declarations[1], [...declarations[0], ...first.details.loaded]);
  assert.deepEqual(explicit.details.loaded, [large]);
  assert.deepEqual(gui.details.loaded.sort(), ["mcp__computer_use__dispatch", "mcp__computer_use__help"]);
  assert.deepEqual(new Set(declarations[2]), new Set([...declarations[1], large, ...gui.details.loaded]));
  assert.deepEqual(repeat.details.loaded, []);
  assert.deepEqual(declarations[3], declarations[2]);
});

test("invalid limits and empty queries never activate tools", async t => {
  const { results, declarations } = await run(t, [{ query: large, limit: 0 }, "  "]);
  assert.ok(results.every(result => result.isError));
  assert.deepEqual(declarations.at(-1), declarations[0]);
});
