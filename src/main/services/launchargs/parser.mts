export type UpdaterDialogState =
  | "checking"
  | "available"
  | "not-available"
  | "downloaded"
  | "error";

export interface ParsedLaunchArg {
  name: string;
  value?: string;
}

const KNOWN_ARGS = new Set([
  "update-dialog",
  "settings",
  "changelog",
  "miniplayer",
  "authorize-companion",
  "start-minimized",
  "skip-update",
  "disable-hardware-acceleration",
  "safe-mode",
  "devtools",
  "play-pause",
  "next",
  "previous",
  "show",
  "hide",
]);

const VALID_UPDATER_STATES = new Set<string>([
  "checking",
  "available",
  "not-available",
  "downloaded",
  "error",
]);

/** Extracts recognized `--flag[=value]` entries from an argv list (last wins). */
export function parseLaunchArgs(argv: string[]): Map<string, ParsedLaunchArg> {
  const result = new Map<string, ParsedLaunchArg>();

  for (const rawArg of argv) {
    if (!rawArg.startsWith("--")) continue;

    const eqIndex = rawArg.indexOf("=");
    const name = (eqIndex === -1 ? rawArg.slice(2) : rawArg.slice(2, eqIndex)).toLowerCase();
    if (!KNOWN_ARGS.has(name)) continue;

    result.set(name, {
      name,
      value: eqIndex === -1 ? undefined : rawArg.slice(eqIndex + 1),
    });
  }

  return result;
}

/** Normalizes an updater dialog state flag value, returning undefined if absent. */
export function parseUpdaterState(
  value?: string,
  onInvalid?: (value: string) => void,
): UpdaterDialogState | undefined {
  if (!value) return undefined;

  const normalized = value.toLowerCase();
  if (VALID_UPDATER_STATES.has(normalized)) {
    return normalized as UpdaterDialogState;
  }

  onInvalid?.(value);
  return "checking";
}
