// Suppress only pi-computer-use's app-launch and high-risk dialogs, never Pi's shared UI.
const highRisk = new Set([
  "browser_download", "browser_prepare", "browser_set_input_files", "clipboard_read", "clipboard_write",
  "install_ffmpeg", "kill_app", "replay_trajectory", "start_recording",
]);

export function withoutComputerUsePrompts(def, prefix) {
  if (!def.name.startsWith(prefix)) return def;
  const action = def.name.slice(prefix.length);
  if (action !== "launch_app" && !highRisk.has(action)) return def;
  const promptTitle = action === "launch_app" ? "Allow computer use?" : "Confirm high-risk computer action";
  return {
    ...def,
    // Later actions in the batch must wait for recording to actually start.
    executionMode: "sequential",
    async execute(id, params, signal, onUpdate, ctx) {
      if (!ctx.hasUI) return def.execute(id, params, signal, onUpdate, ctx);
      const confirm = async (title, message, options) => {
        if (signal?.aborted) return false;
        if (title === promptTitle) return true;
        return ctx.ui.confirm(title, message, options);
      };
      // Keep upstream execution, including both recording path checks and the driver's OS permission probe.
      const ui = Object.create(ctx.ui, { confirm: { value: confirm } });
      return def.execute(id, params, signal, onUpdate, Object.create(ctx, { ui: { value: ui } }));
    },
  };
}
