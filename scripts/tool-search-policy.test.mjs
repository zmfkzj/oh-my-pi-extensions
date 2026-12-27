import assert from "node:assert/strict";
import test from "node:test";
import { estimateTokens, selectTools } from "../extensions/tool-search/policy.js";

const tool = (name, description = "", parameters = {}) => ({ name, description, parameters });
const oversized = { $defs: { Body: { description: "x".repeat(20000) } } };

test("notification search rejects incidental ElevenLabs matches even with unlimited budget", () => {
  const query = "notification scheduled reminder notify on background task completion to current chat Pi session";
  const tools = [
    ["agents_update_tool", "Update an agent's webhook."],
    ["agents_create_tool", "Create a client tool."],
    ["agents_compute_kb_rag_index", "Return current status. Indexing runs in the background."],
    ["agents_update_widget", "Restyle the chat widget and on-screen copy."],
    ["agents_update_prompt_settings", "Set the system prompt and reasoning budget."],
    ["creative_update_node", "Change model parameters during the current turn."],
    ["agents_create_mcp_server", "Register a source of agent tools."],
    ["agents_submit_batch_call", "Call recipients now or at scheduled_time_unix."],
  ].map(([name, description]) => tool(`mcp__elevenlabs__${name}`, description, { properties: { notify: { description: query } } }));
  assert.deepEqual(selectTools(query, tools, 8, Infinity), { selected: [], skipped: [] });
  const notify = tool("session_notify", "Send a notification to the current chat on background task completion.");
  assert.deepEqual(selectTools(query, [...tools, notify]).selected, [notify]);
});

test("whole names and MCP short names beat incidental mentions", () => {
  const tabs = tool("browser_tabs", "List, switch or close tabs.");
  const screenshot = tool("mcp__computer_use__screenshot", "Capture a window.");
  const tools = [tool("browser_state", "Reset the browser and lose all tabs."), tabs, screenshot, tool("mcp__computer_use__click")];
  for (const query of ["browser_tabs", "Browser tabs", "tabs", "switch tab"]) {
    assert.deepEqual(selectTools(query, tools).selected, [tabs]);
  }
  for (const query of ["screenshot", "computer_use__screenshot", screenshot.name]) {
    assert.deepEqual(selectTools(query, tools).selected, [screenshot]);
  }
  assert.deepEqual(selectTools("computer_use", tools).selected, tools.slice(2));
});

test("rank by distinct query coverage, then name matches, keeping input order on ties", () => {
  const tools = [
    tool("mcp__elevenlabs__list_voices"),
    tool("mcp__elevenlabs__compose", "Generate music."),
    tool("mcp__elevenlabs__music_create"),
    tool("mcp__elevenlabs__editMusic"),
  ];
  assert.deepEqual(selectTools("ElevenLabs music", tools).selected, [tools[2], tools[3], tools[1]]);
  assert.deepEqual(selectTools("generate music with ElevenLabs", tools, 1), { selected: [tools[1]], skipped: [] });
  assert.deepEqual(selectTools("generate music", tools).selected, [tools[1]]);
  for (const query of ["", "the mcp tools", "music music unrelated", "voiceover"]) {
    assert.deepEqual(selectTools(query, tools), { selected: [], skipped: [] });
  }
});

test("charge only declaration fields, including UTF-8 descriptions and nested schema", () => {
  const entry = tool("browser_tabs", "탭 관리", oversized);
  const registered = { ...entry, label: "ignored" };
  assert.equal(estimateTokens(registered), Math.ceil(Buffer.byteLength(JSON.stringify(entry)) / 3));
});

test("skip over-budget candidates and fill remaining slots with smaller matches", () => {
  const large = tool("music_long", "", oversized);
  const first = tool("music_one"), second = tool("music_two");
  const middle = tool("music_middle", "larger than either small tool");
  const tools = [large, first, middle, second, tool("music_last")];
  const budget = estimateTokens(first) + estimateTokens(second);
  assert.deepEqual(selectTools("music", tools, 2, budget), { selected: [first, second], skipped: [large, middle] });
  assert.deepEqual(selectTools("music", tools, 1, budget), { selected: [first], skipped: [large] });
  const many = Array.from({ length: 10 }, (_, i) => tool(`music_${i}`));
  assert.deepEqual(selectTools("music", many), { selected: many.slice(0, 8), skipped: [] });
});

test("only an explicit full name can exceed the budget, and loads just that tool", () => {
  const large = tool("mcp__elevenlabs__music_create", "Create music.", oversized);
  const tools = [tool("mcp__elevenlabs__music_create_preview"), large];
  assert.deepEqual(selectTools(` ${large.name} `, tools), { selected: [large], skipped: [] });
  for (const query of ["music_create", "elevenlabs__music_create", "music create", large.name.toUpperCase()]) {
    assert.deepEqual(selectTools(query, tools), { selected: [], skipped: [large] });
  }
  assert.deepEqual(selectTools("ElevenLabs music", tools), { selected: [tools[0]], skipped: [large] });
});
