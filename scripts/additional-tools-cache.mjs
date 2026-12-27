// Standalone Responses experiment. No Pi settings, tool execution, retries or model discovery.
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

const usage = `node scripts/additional-tools-cache.mjs --live
20 sequential gpt-6.3-astra requests (4 groups x 5), up to 128 output tokens each.
Set CLIPROXYAPI_API_KEY and optionally CLIPROXYAPI_BASE_URL (default http://127.0.0.1:8317/v1).
Without --live no requests are made. Output: one JSON record per response.`;

const resources = ["invoice", "shipment", "order", "product", "warehouse", "supplier", "contract", "account",
  "payment", "customer", "ticket", "project", "event", "document", "report", "subscription"];
const operations = ["search", "export", "summarize", "compare", "validate", "preview"];
const choice = (...values) => ({ type: "string", enum: values });
const object = (properties, ...required) => ({ type: "object", properties, required, additionalProperties: false });

// Vary both the selected fields and the operation-specific part of the schema.
function tool(resource, operation) {
  const fields = choice(`${resource}_id`, `${resource}_name`, "status", "region", "owner", "created_at", "updated_at");
  const range = object({ start: { type: "string" }, end: { type: "string" }, timezone: { type: "string" } }, "start", "end");
  const options = {
    search: { sort_by: fields, order: choice("asc", "desc"), cursor: { type: "string" } },
    export: { format: choice("csv", "json", "parquet"), columns: { type: "array", items: fields } },
    summarize: { group_by: fields, interval: choice("day", "week", "month"), include_empty: { type: "boolean" } },
    compare: { reference_period: range, show: choice("changes", "all") },
    validate: { checks: { type: "array", items: choice("required", "unique", "references") }, fail_fast: { type: "boolean" } },
    preview: { template: choice("compact", "detailed", "print"), highlight: fields, locale: { type: "string" } },
  };
  return {
    type: "function", name: `${operation}_${resource}_records`, strict: null,
    description: `Use ${operation} mode on ${resource} records in one workspace. Filters are combined with AND.`,
    parameters: object({
      workspace_id: { type: "string", description: "Workspace containing the requested records." },
      period: range,
      scope: object({
        departments: { type: "array", items: { type: "string" }, maxItems: 50 },
        visibility: choice("private", "team", "organization"),
        include_archived: { type: "boolean" },
        owner_id: { type: "string" },
      }, "visibility"),
      filters: {
        type: "array", maxItems: 20,
        items: object({
          field: fields, operator: choice("equals", "contains", "before", "after", "in"),
          values: { type: "array", items: { type: "string" }, minItems: 1 },
          case_sensitive: { type: "boolean" },
        }, "field", "operator", "values"),
      },
      options: object(options[operation]),
      limit: { type: "integer", minimum: 1, maximum: 500, description: "Maximum records to process per page." },
    }, "workspace_id", "period"),
  };
}

const batch = tools => ({ type: "additional_tools", role: "developer", tools });
const user = { role: "user", content: "Reply with only OK. Do not use tools." };
// Keep the shared prefix well above the prompt caching threshold.
const records = Array.from({ length: 240 }, (_, i) =>
  `Record ${i}: ${resources[i % resources.length]} in workspace ${i % 19}, reference ${10000 + i}, revision ${i % 7}.`).join("\n");

function endpoint(base = "http://127.0.0.1:8317/v1") {
  const url = URL.canParse(base) && new URL(base);
  if (!url || !["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname)
      || url.username || url.password || url.search || url.hash) {
    throw new Error("CLIPROXYAPI_BASE_URL must be a loopback HTTP(S) base URL without credentials, query or fragment");
  }
  url.pathname = `${url.pathname.replace(/\/$/, "")}/responses`;
  return url;
}

async function request(send, url, key, body) {
  const response = await send(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(60_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  }).catch(() => { throw new Error("Request failed or timed out"); });
  if (!response.ok) throw new Error(`Responses HTTP ${response.status}`);
  const result = await response.json().catch(() => { throw new Error("Expected a JSON response"); });
  if (result?.status !== "completed" || !Array.isArray(result.output)
      || !result.output.some(item => item?.role === "assistant" && item.type === "message")) {
    throw new Error("Expected a completed assistant response");
  }
  const prompt = result.usage?.input_tokens;
  const read = result.usage?.input_tokens_details?.cached_tokens;
  if (!Number.isSafeInteger(prompt) || prompt <= 0 || !Number.isSafeInteger(read) || read < 0 || read > prompt) {
    throw new Error("Missing or invalid usage.input_tokens or input_tokens_details.cached_tokens");
  }
  return { prompt, read, output: result.output };
}

export async function main(args, env, send = fetch, log = console.log) {
  if (args.length !== 1 || args[0] !== "--live") {
    if (args.length && !(args.length === 1 && args[0] === "--help")) throw new Error(usage);
    return log(usage);
  }
  const url = endpoint(env.CLIPROXYAPI_BASE_URL);
  const key = env.CLIPROXYAPI_API_KEY?.trim();
  if (!key) throw new Error("Set CLIPROXYAPI_API_KEY");
  const run = randomUUID();
  const catalog = resources.flatMap(resource => operations.map(operation => tool(resource, operation)));
  // ~36k o200k_base tokens of compact JSON; only the returned usage measures the actual prompt.
  for (const [group, count] of Object.entries({ control: 0, small: 1, medium: 16, large: catalog.length })) {
    const id = `${run}-${group}`;
    const input = [
      { role: "developer", content: `Synthetic session ${id}. Never call tools. Reply only OK.` },
      batch([tool("audit", "search")]),
      { role: "user", content: `Reference records:\n${records}` },
      { role: "assistant", content: "OK" }, user,
    ];
    const body = {
      model: "gpt-6.3-astra", prompt_cache_key: id, stream: false, store: false, max_output_tokens: 128,
      reasoning: { effort: "low" }, include: ["reasoning.encrypted_content"], input,
    };
    let previous;
    for (const phase of ["baseline", "repeat", "notice", "first", "second"]) {
      if (phase === "notice") {
        input.push({ role: "developer", content: "Tool availability update. Continue to reply only OK without using tools." });
        if (count) input.push(batch(catalog.slice(0, count)));
      } else if (phase === "first" || phase === "second") {
        input.push(...previous.output, user);
      }
      const current = await request(send, url, key, body);
      const { prompt, read } = current;
      log(JSON.stringify({
        run, group, phase, added_tools: phase === "baseline" || phase === "repeat" ? 0 : count,
        input_tokens: prompt, cached_tokens: read, input_delta: previous ? prompt - previous.prompt : null,
        min_input_minus_cached: previous ? Math.min(previous.prompt, prompt) - read : null,
      }));
      previous = current;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), process.env).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
