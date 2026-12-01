import { app } from "electron";
import log from "electron-log";
import type { MemoryStoreSchema } from "~shared/store/schema";
import type { DependencyConstructor } from "~shared/types";
import ConfigStore from "../configstore";
import MemoryStore from "../memorystore";
import ProtectedAPIManager from "../protectedapimanager";
import Service from "../service";
import AppWindowManager from "../windowmanager";
import { parseLaunchArgs, parseUpdaterState, type ParsedLaunchArg, type UpdaterDialogState } from "./parser.mjs";

export type { UpdaterDialogState };

export interface LaunchWindowActions {
  openUpdaterDialog: (state?: UpdaterDialogState) => void;
  openSettings: () => void;
  openChangelog: () => void;
  openMiniplayer: () => void;
  openAuthorizeCompanion: () => void;
}

const REMOTE_COMMANDS: Record<string, string> = {
  "play-pause": "playPause",
  next: "next",
  previous: "previous",
};

export default class LaunchArgsManager extends Service {
  public static override readonly dependencies: DependencyConstructor<Service>[] = [
    ConfigStore,
    MemoryStore<MemoryStoreSchema>,
    ProtectedAPIManager,
    AppWindowManager,
  ];

  private parsedArgs: Map<string, ParsedLaunchArg> = new Map();
  private windowActions?: LaunchWindowActions;

  public readonly state = {
    skipUpdateCheck: false,
    startMinimized: false,
    forceDevTools: false,
    gpuDisabledByFlag: false,
    safeModeEnabled: false,
  };

  public override onPreInitialized() {
    this.parsedArgs = parseLaunchArgs(process.argv);
    if (this.parsedArgs.size > 0) {
      const names = Array.from(this.parsedArgs.keys(), (n) => `--${n}`);
      log.info(`Parsed launch arguments: ${names.join(", ")}`);
    }

    for (const arg of this.parsedArgs.values()) {
      this.runPreInitArg(arg.name);
    }
  }

  public override onInitialized() {
    const memoryStore = this.getDependency(MemoryStore<MemoryStoreSchema>);
    if (this.state.gpuDisabledByFlag) memoryStore.set("gpuDisabledByFlag", true);
    if (this.state.safeModeEnabled) memoryStore.set("safeModeEnabled", true);
    log.info("LaunchArgsManager initialized");
  }

  public override onPostInitialized() {}
  public override onTerminated() {}

  public isDevToolsEnabled(): boolean {
    if (!app.isPackaged || this.state.forceDevTools) return true;

    return this.getDependency(ConfigStore).get("developer.enableDevTools");
  }

  public runReady(actions: LaunchWindowActions) {
    this.windowActions = actions;
    for (const arg of this.parsedArgs.values()) {
      this.runRuntimeArg(arg, "ready");
    }
  }

  public handleSecondInstance(commandLine: string[]): boolean {
    const args = parseLaunchArgs(commandLine);
    let handled = false;
    for (const arg of args.values()) {
      if (this.runRuntimeArg(arg, "secondInstance")) {
        handled = true;
      }
    }
    return handled;
  }

  private runPreInitArg(name: string) {
    switch (name) {
      case "update-dialog":
        this.state.skipUpdateCheck = true;
        break;
      case "skip-update":
        this.state.skipUpdateCheck = true;
        log.info("Launch arg: skipping startup update check");
        break;
      case "start-minimized":
        this.state.startMinimized = true;
        log.info("Launch arg: starting minimized");
        break;
      case "disable-hardware-acceleration":
        this.state.gpuDisabledByFlag = true;
        app.disableHardwareAcceleration();
        log.info("Launch arg: hardware acceleration disabled");
        break;
      case "safe-mode":
        this.state.safeModeEnabled = true;
        log.info("Launch arg: safe mode enabled (integrations disabled)");
        break;
      case "devtools":
        this.state.forceDevTools = true;
        if (!app.isPackaged) {
          this.getDependency(AppWindowManager).autoOpenDevTools = true;
        }
        log.info("Launch arg: DevTools force-enabled");
        break;
    }
  }

  private runRuntimeArg(arg: ParsedLaunchArg, phase: "ready" | "secondInstance"): boolean {
    try {
      switch (arg.name) {
        case "update-dialog":
          this.windowActions?.openUpdaterDialog(
            parseUpdaterState(arg.value, (v) => log.warn(`Invalid updater dialog state '${v}', defaulting to 'checking'`)),
          );
          return true;
        case "settings":
          this.windowActions?.openSettings();
          return true;
        case "changelog":
          this.windowActions?.openChangelog();
          return true;
        case "miniplayer":
          this.windowActions?.openMiniplayer();
          return true;
        case "authorize-companion":
          this.windowActions?.openAuthorizeCompanion();
          return true;
        case "show":
          if (phase !== "secondInstance") return false;
          this.getDependency(AppWindowManager).focusMainOrCloseMiniplayer();
          return true;
        case "hide":
          if (phase !== "secondInstance") return false;
          this.getDependency(AppWindowManager).hideMainWindows();
          return true;
        default: {
          if (phase !== "secondInstance") return false;
          const command = REMOTE_COMMANDS[arg.name];
          if (!command) return false;
          this.getDependency(ProtectedAPIManager).createOrGetAPI("RemoteControl").postMessage("execute", command);
          return true;
        }
      }
    } catch (error) {
      log.error(`Failed to execute launch arg '--${arg.name}' (${phase})`, error);
      return true;
    }
  }
}
