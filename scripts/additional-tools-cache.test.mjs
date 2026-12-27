import assert from "node:assert/strict";
import test from "node:test";
import { main } from "./additional-tools-cache.mjs";

const env = { CLIPROXYAPI_API_KEY: "synthetic-secret", CLIPROXYAPI_BASE_URL: "http://localhost:9876/v1/" };
const live = ["--live"];
const output = i => [
  { type: "reasoning", id: `rs_${i}`, encrypted_content: `opaque_${i}`, summary: [] },
  { type: "message", id: `msg_${i}`, role: "assistant", content: [{ type: "output_text", text: `OK ${i}` }] },
];

test("requires explicit opt-in, a key, and a loopback URL without credentials", async () => {
  let sent = false;
  const send = async () => { sent = true; return new Response(); };
  for (const args of [[], ["--help"]]) {
    await main(args, env, send, line => assert.match(line, /--live/));
  }
  await assert.rejects(main(["--live", "--other"], env, send), /--live/);
  await assert.rejects(main(live, {}, send), /CLIPROXYAPI_API_KEY/);
  for (const base of ["https://example.org", "http://localhost.example.org", "file://localhost/v1",
    "http://synthetic-secret@localhost", "http://127.0.0.1/?key=synthetic-secret", "not a URL"]) {
    await assert.rejects(main(live, { ...env, CLIPROXYAPI_BASE_URL: base }, send), /loopback/);
  }
  assert.equal(sent, false);
});

test("four isolated, five-request sequences repeat exactly then append only; usage is measured", async () => {
  const calls = [];
  const rows = [];
  const send = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    const [input_tokens, cached_tokens] = [[4096, 0], [4096, 3968], [6000, 4096], [6050, 6016], [6040, 5888]][(calls.length - 1) % 5];
    return Response.json({ status: "completed", output: output(calls.length), usage: { input_tokens, input_tokens_details: { cached_tokens } } });
  };
  await main(live, env, send, line => rows.push(JSON.parse(line)));
  assert.equal(calls.length, 20);
  assert.equal(rows.length, 20);
  assert.doesNotMatch(JSON.stringify(rows), /synthetic-secret|opaque_/);
  assert.equal(new Set(rows.map(row => row.run)).size, 1);
  assert.equal(new Set(calls.map(call => call.body.prompt_cache_key)).size, 4);
  for (const [index, { url, options, body }] of calls.entries()) {
    assert.equal(url.href, "http://localhost:9876/v1/responses");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers.Authorization, `Bearer ${env.CLIPROXYAPI_API_KEY}`);
    assert.equal(body.model, "gpt-6.3-astra");
    assert.equal(body.store, false);
    assert.equal(body.max_output_tokens, 128);
    assert.equal(body.tools, undefined);
    assert.equal(body.prompt_cache_key, `${rows[index].run}-${rows[index].group}`);
    assert.ok(body.input[0].content.includes(body.prompt_cache_key));
    if (index % 5) {
      const before = calls[index - 1].body.input;
      assert.equal(JSON.stringify(body.input.slice(0, before.length)), JSON.stringify(before));
    }
  }
  for (const [i, [group, count]] of Object.entries({ control: 0, small: 1, medium: 16, large: 96 }).entries()) {
    const start = 5 * i;
    const slice = rows.slice(start, start + 5);
    assert.ok(slice.every(row => row.group === group));
    assert.deepEqual(slice.map(row => row.phase), ["baseline", "repeat", "notice", "first", "second"]);
    assert.deepEqual(slice.map(row => row.added_tools), [0, 0, count, count, count]);
    assert.deepEqual(slice.map(row => row.cached_tokens), [0, 3968, 4096, 6016, 5888]);
    assert.deepEqual(slice.map(row => row.input_delta), [null, 0, 1904, 50, -10]);
    assert.deepEqual(slice.map(row => row.min_input_minus_cached), [null, 128, 0, -16, 152]);
    assert.equal(calls[start].options.body, calls[start + 1].options.body);
    const [baseline, , notice, first, second] = calls.slice(start, start + 5).map(call => call.body.input);
    assert.equal(baseline.filter(item => item.type === "additional_tools").length, 1);
    const suffix = notice.slice(baseline.length);
    assert.equal(suffix.length, count ? 2 : 1);
    assert.equal(suffix[0].role, "developer");
    assert.equal(typeof suffix[0].content, "string");
    if (count) {
      const { role, type, tools } = suffix[1];
      assert.equal(role, "developer");
      assert.equal(type, "additional_tools");
      assert.equal(tools.length, count);
      assert.equal(new Set(tools.map(tool => tool.name)).size, count);
      assert.ok(tools.every(tool => tool.strict === null && tool.parameters.properties.filters.items.type === "object"));
      if (group === "large") {
        assert.ok(JSON.stringify(tools).length > 150_000);
        assert.ok(new Set(tools.map(tool => JSON.stringify(tool.parameters.properties.options))).size > 5);
      }
    }
    const user = baseline.at(-1);
    assert.equal(user.role, "user");
    assert.deepEqual(first.slice(notice.length), [...output(start + 3), user]);
    assert.deepEqual(second.slice(first.length), [...output(start + 4), user]);
  }
});

test("missing usage is not zero; HTTP, protocol and network errors stop without retrying or leaking secrets", async () => {
  const ids = new Set();
  const missing = { input_tokens: 100, input_tokens_details: {} };
  for (const { reply, error } of [
    { reply: Response.json({ status: "completed", output: output(1), usage: missing }), error: /cached_tokens/ },
    { reply: Response.json({ status: "incomplete", output: [] }), error: /completed/ },
    { reply: new Response(env.CLIPROXYAPI_API_KEY, { status: 429 }), error: /HTTP 429/ },
    { reply: new Response(env.CLIPROXYAPI_API_KEY), error: /JSON/ },
    { reply: null, error: /Request failed/ },
  ]) {
    let attempts = 0;
    const send = async (_, options) => {
      attempts++;
      ids.add(JSON.parse(options.body).prompt_cache_key);
      if (!reply) throw new Error(env.CLIPROXYAPI_API_KEY);
      return reply;
    };
    await assert.rejects(main(live, env, send, () => assert.fail("unexpected result")), failure => {
      assert.match(failure.message, error);
      assert.doesNotMatch(failure.message, /synthetic-secret/);
      return true;
    });
    assert.equal(attempts, 1);
  }
  assert.equal(ids.size, 5, "each run has a new cache key");
});
