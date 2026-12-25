import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { promptCompat } from "../extensions/prompt-compat/index.js";
import { findPi, manifestExtensions, startPiSession } from "./pi-harness.mjs";

const found = findPi();
const entries = manifestExtensions(path => path.includes("prompt-compat") || path.startsWith("./orche/"));
const original = "You are a coding assistant running inside pi, a coding agent harness. Help users inspect files, run commands, and modify code.";
const revised = "You are a coding assistant running inside a coding agent harness. Help users inspect files, run commands, and modify code.";
const docs = "non-LLM models such as classifiers and image models (docs/codemode.md)";
const shortDocs = "non-LLM models such as classifiers (docs/codemode.md)";

test("only Pi's default sections change, including later patches; no mutation or duplicate rewrite", () => {
  const head = { role: "system", sections: { preamble: original, project_context: docs }, toolsAdded: [{ name: "read" }], timestamp: 1 };
  const user = { role: "user", content: original };
  const patch = { role: "system", sections: { docs: `before ${docs} after`, skills: null }, toolsRemoved: [{ name: "read" }] };
  const custom = { role: "system", sections: { preamble: `${original}\n${docs}`, docs: null } };
  const messages = [head, user, patch, custom];
  const snapshot = structuredClone(messages);
  const result = promptCompat({ messages });
  assert.deepEqual(messages, snapshot);
  assert.deepEqual(result.messages, [
    { ...head, sections: { preamble: revised, project_context: docs } }, user,
    { ...patch, sections: { docs: `before ${shortDocs} after`, skills: null } }, custom,
  ]);
  assert.equal(result.messages[1], user);
  assert.equal(result.messages[3], custom);
  assert.equal(promptCompat(result), undefined);
});

test("the bundle rewrites every request on an unrelated provider, including an isolated Orche sub-worker", async t => {
  const h = await startPiSession(found, {
    extensionPaths: entries,
    setup: ({ agentDir }) => writeFileSync(join(agentDir, "orche.config.json"), JSON.stringify({ mainMode: "direct", routes: {}, records: { enabled: false } })),
    steps: ai => {
      const call = (name, args) => ai.fauxAssistantMessage(ai.fauxToolCall(name, args), { stopReason: "toolUse" });
      return [
        call("orche_spawn", { reason: "isolation", workers: [{ name: "probe", role: "answer", request: "Say hello" }] }),
        call("report_result", { kind: "answer", summary: "Hello", data: {} }),
        ai.fauxAssistantMessage("Done"),
      ];
    },
  });
  t.after(() => h.dispose());
  await h.session.prompt("Say hello");
  assert.deepEqual(h.errors, []);
  assert.deepEqual(h.requests.map(r => r.tools.some(tool => tool.name === "report_result")), [false, true, false]);
  for (const { systemPrompt } of h.requests) {
    assert.ok(systemPrompt.includes(revised));
    assert.ok(systemPrompt.includes(shortDocs));
    assert.ok(!systemPrompt.includes(original) && !systemPrompt.includes(docs));
  }
  const stored = h.session.messages.find(message => message.role === "system").sections;
  assert.equal(stored.preamble, original);
  assert.ok(stored.docs.includes(docs));
});

test("a custom system prompt quoting the original wording is not rewritten", async t => {
  const custom = `Custom: ${original}\n${docs}`;
  const h = await startPiSession(found, {
    extensionPaths: entries, resourceOptions: { systemPromptOverride: () => custom },
    steps: ai => [ai.fauxAssistantMessage("OK")],
  });
  t.after(() => h.dispose());
  await h.session.prompt("Hello");
  assert.ok(h.requests[0].systemPrompt.includes(custom));
});
