import { fileURLToPath } from "node:url";

// Match Pi's own sections, never the rendered prompt (which includes project and user instructions).
const preamble = "You are a coding assistant running inside pi, a coding agent harness. Help users inspect files, run commands, and modify code.";
const docs = "non-LLM models such as classifiers and image models (docs/codemode.md)";

/** Apply the same wording to the initial prompt and any later section patches, only for this request. */
export function promptCompat({ messages }) {
  let result;
  for (const [index, message] of messages.entries()) {
    if (message.role !== "system" || !message.sections) continue;
    const sections = message.sections;
    const changePreamble = sections.preamble === preamble;
    const changeDocs = typeof sections.docs === "string" && sections.docs.includes(docs);
    if (!changePreamble && !changeDocs) continue;
    const next = { ...sections };
    if (changePreamble) next.preamble = preamble.replace("inside pi, a", "inside a");
    if (changeDocs) next.docs = sections.docs.replace(docs, "non-LLM models such as classifiers (docs/codemode.md)");
    result ??= messages.slice();
    result[index] = { ...message, sections: next };
  }
  if (result) return { messages: result };
}

export default function promptCompatibility(pi) {
  pi.on("context_with_system", promptCompat);
  // Orche sessions are isolated; load the same stateless hook there, not the rest of the umbrella.
  pi.events.on("orche:worker-extensions", ({ provide }) => provide(fileURLToPath(import.meta.url)));
}
