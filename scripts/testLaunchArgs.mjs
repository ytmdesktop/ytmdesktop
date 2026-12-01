import { spawn } from "node:child_process";
import { stdin as input, stdout as output } from "node:process";
import readline from "node:readline/promises";
import { setTimeout as delay } from "node:timers/promises";

const IS_WINDOWS = process.platform === "win32";

const PRIMARY_TESTS = [
  ["--update-dialog", "Updater window stays open showing 'Checking for updates...'"],
  ["--update-dialog=available", "Updater window stays open showing 'Downloading update...'"],
  ["--update-dialog=downloaded", "Updater window stays open showing 'Restarting for update...'"],
  ["--update-dialog=not-available", "Updater window stays open showing 'No updates available'"],
  ["--update-dialog=error", "Updater window stays open showing 'Error checking for updates'"],
  ["--settings", "Main window opens and Settings modal opens automatically"],
  ["--changelog", "Main window opens and Changelog modal opens automatically"],
  ["--miniplayer", "Miniplayer window opens and Main window hides"],
  ["--authorize-companion", "Authorize Companion window opens with debug app & code"],
  ["--start-minimized", "App launches hidden to tray (main window does not appear)"],
  ["--skip-update", "App skips the startup updater splash/check"],
  ["--disable-hardware-acceleration", "Hardware acceleration is disabled for this session"],
  ["--safe-mode", "All integrations are skipped/disabled for this session"],
  ["--devtools", "DevTools and YTMView Inspect menu item are enabled"],
];

const SECOND_INSTANCE_TESTS = [
  ["--hide", "Running Main/Miniplayer window hides to tray"],
  ["--show", "Hidden Main window restores and focuses"],
  ["--play-pause", "Playback toggles Play/Pause on the running instance"],
  ["--next", "Skips to the next track on the running instance"],
  ["--previous", "Skips to the previous track on the running instance"],
  ["--settings", "Settings window opens/focuses on the running instance"],
  ["--changelog", "Changelog window opens/focuses on the running instance"],
  ["--miniplayer", "Miniplayer window opens/focuses on the running instance"],
  ["--update-dialog=downloaded", "Updater dialog opens on the running instance in 'downloaded' state"],
  ["--authorize-companion", "Authorize Companion window opens on the running instance"],
];

const cliArgs = process.argv.slice(2);
const verbose = cliArgs.includes("--verbose");
const filters = cliArgs.filter((a) => !a.startsWith("--verbose"));
const pick = (queue) => (filters.length === 0 ? queue : queue.filter(([flag]) => filters.some((f) => flag.includes(f))));

let activeChild = null;
let stopping = false;

function spawnApp(args) {
  stopping = false;
  const child = spawn("pnpm", args, { detached: !IS_WINDOWS, shell: IS_WINDOWS, stdio: ["ignore", "pipe", "pipe"] });
  const forward = (chunk) => {
    if (stopping) return;
    const text = chunk.toString();
    if (verbose) return output.write(text);
    for (const line of text.split(/\r?\n/)) {
      const lower = line.toLowerCase();
      if (line.includes("Launch arg") || line.includes("Parsed launch") || lower.includes("[error]") || lower.includes("fatal") || lower.includes("crash")) {
        console.log(`  [app] ${line}`);
      }
    }
  };
  child.stdout?.on("data", forward);
  child.stderr?.on("data", forward);
  return child;
}

const groupAlive = (pid) => {
  try { process.kill(-pid, 0); return true; } catch { return false; }
};

async function stopProcessGroup(child) {
  if (!child?.pid) return;
  const pid = child.pid;
  stopping = true;
  child.stdout?.removeAllListeners("data");
  child.stderr?.removeAllListeners("data");

  if (IS_WINDOWS) {
    await new Promise((resolve) => {
      const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
      killer.once("error", resolve);
      killer.once("exit", resolve);
    });
    return;
  }

  for (const [signal, waitMs] of [["SIGINT", 1500], ["SIGTERM", 1000], ["SIGKILL", 500]]) {
    if (!groupAlive(pid)) return;
    try { process.kill(-pid, signal); } catch { return; }
    const deadline = Date.now() + waitMs;
    while (groupAlive(pid) && Date.now() < deadline) await delay(100);
    if (!groupAlive(pid)) return;
  }
}

async function promptAction(rl, message) {
  try {
    const answer = (await rl.question(message)).trim().toLowerCase();
    if (answer === "q" || answer === "quit") return "quit";
    if (answer === "s" || answer === "skip") return "skip";
    return "next";
  } catch (error) {
    if (error?.code === "ABORT_ERR" || error?.name === "AbortError") return "quit";
    throw error;
  }
}

async function main() {
  const rl = readline.createInterface({ input, output });
  let cleaningUp = false;
  const cleanupAndExit = async () => {
    if (cleaningUp) return;
    cleaningUp = true;
    await stopProcessGroup(activeChild);
    activeChild = null;
    rl.close();
    process.exit(0);
  };
  process.on("SIGINT", cleanupAndExit);
  rl.on("SIGINT", cleanupAndExit);

  const primaryQueue = pick(PRIMARY_TESTS);
  const secondQueue = pick(SECOND_INSTANCE_TESTS);
  console.log(`\nLaunch Argument Interactive Tester (${primaryQueue.length} primary, ${secondQueue.length} second-instance)\nControls: [Enter] close & next | [q] quit\n`);

  for (const [i, [flag, expect]] of primaryQueue.entries()) {
    console.log(`\n[Primary ${i + 1}/${primaryQueue.length}] Launching with ${flag}\n  Expect: ${expect}`);
    activeChild = spawnApp(["start", "--", flag]);
    const action = await promptAction(rl, "  Press [Enter] to close app and test next ([q] quit): ");
    await stopProcessGroup(activeChild);
    activeChild = null;
    if (action === "quit") return cleanupAndExit();
  }

  if (secondQueue.length > 0) {
    console.log("\n=== Phase 2: Second-Instance Launch Arguments ===\nLaunching base instance...");
    activeChild = spawnApp(["start"]);
    const readyAction = await promptAction(rl, "Wait for the app to load (start playing a track to verify media controls), then press [Enter] to start ([s] skip phase / [q] quit): ");
    if (readyAction === "quit") return cleanupAndExit();

    if (readyAction !== "skip") {
      for (const [i, [flag, expect]] of secondQueue.entries()) {
        console.log(`\n[Second-Instance ${i + 1}/${secondQueue.length}] Sending ${flag}\n  Expect: ${expect}`);
        await new Promise((resolve, reject) => {
          const child = spawn("pnpm", ["exec", "electron", ".", flag], { shell: IS_WINDOWS, stdio: verbose ? "inherit" : "ignore" });
          child.once("error", reject);
          child.once("exit", resolve);
        });
        if ((await promptAction(rl, "  Press [Enter] to test next ([q] quit): ")) === "quit") return cleanupAndExit();
      }
    }
    console.log("\nClosing base instance...");
    await stopProcessGroup(activeChild);
    activeChild = null;
  }

  console.log("\nAll launch argument tests completed.");
  rl.close();
}

main().catch(async (err) => {
  console.error(err);
  await stopProcessGroup(activeChild);
  process.exit(1);
});
