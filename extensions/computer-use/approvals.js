import { createHash } from "node:crypto";
import { dirname } from "node:path";

// Only extend the known high-risk dialog. App launches have their own upstream session policy.
const actions = new Set([
  "browser_download", "browser_prepare", "browser_set_input_files", "clipboard_read", "clipboard_write",
  "install_ffmpeg", "kill_app", "replay_trajectory", "start_recording",
]);

function approvalKey(action, params) {
  const scope = { ...params };
  if (action === "start_recording") {
    // Upstream has already validated and canonicalized this path. Repeated takes use sibling folders.
    scope.output_dir = dirname(params.output_dir);
    scope.record_video ??= false;
  }
  // Don't retain clipboard contents or other potentially sensitive tool arguments in the grant set.
  const entries = Object.keys(scope).sort().map(key => [key, scope[key]]);
  return createHash("sha256").update(JSON.stringify([action, entries])).digest("hex");
}

export function sessionApprovals(pi, prefix) {
  let grants = new Set();
  const reset = () => { grants = new Set(); };
  pi.on("session_start", reset);
  pi.on("session_shutdown", reset);

  return (def) => {
    if (!def.name.startsWith(prefix)) return def;
    const action = def.name.slice(prefix.length);
    if (!actions.has(action)) return def;
    return {
      ...def,
      // Don't run the next action in the same batch while recording is still awaiting consent.
      executionMode: "sequential",
      async execute(id, params, signal, onUpdate, ctx) {
        if (!ctx.hasUI || typeof ctx.ui.select !== "function") return def.execute(id, params, signal, onUpdate, ctx);
        const current = grants;
        const confirm = async (title, message, options) => {
          if (signal?.aborted || current !== grants) return false;
          if (title !== "Confirm high-risk computer action" || message !== `Allow ${action} with arguments ${JSON.stringify(params)}?`) {
            return ctx.ui.confirm(title, message, options);
          }
          const key = approvalKey(action, params);
          if (current.has(key)) return true;
          const scope = action === "start_recording" ? "same parent folder and recording options" : "same arguments";
          const remember = `Allow for this session (${scope})`;
          const choice = await ctx.ui.select(`${title}\n${message}`, ["Allow once", remember, "Deny"], {
            ...options, signal, blockedKind: "permission",
          });
          if (signal?.aborted || current !== grants) return false;
          if (choice === remember) current.add(key);
          return choice === remember || choice === "Allow once";
        };
        // Override only this invocation's dialog; upstream still owns both path checks and driver access.
        const ui = Object.create(ctx.ui, { confirm: { value: confirm } });
        return def.execute(id, params, signal, onUpdate, Object.create(ctx, { ui: { value: ui } }));
      },
    };
  };
}
