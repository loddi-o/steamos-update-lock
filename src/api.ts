import { callable } from "@decky/api";

export type UpdateStatus = "idle" | "in-progress" | "paused" | "successful" | "failed" | "cancelled" | "unknown";

export interface InstallState {
  active: boolean;
  phase: "idle" | "starting" | "running" | "done" | "failed" | "cancelled";
  error: string;
  buildid: string;
  version: string;
}

export interface LockStatus {
  tool_version?: string;
  bundled_version?: string;
  installed?: boolean;
  service_enabled?: boolean;
  state?: "locked" | "unlocked" | "not-installed";
  locked?: boolean;
  dbus_layer?: boolean;
  polkit_layer?: boolean | null;
  temporary_unlock?: boolean;
  healthy?: boolean;
  os_version?: string;
  buildid?: string;
  branch?: string;
  update_status?: UpdateStatus;
  install?: InstallState;
  error?: string;
  ok?: boolean;
  message?: string;
}

export type Branch = "stable" | "beta" | "preview";

export interface Build {
  buildid: string;
  version: string;
  branch: string;
  kind: "current" | "upgrade" | "downgrade";
  latest: boolean;
}

export interface VersionList {
  ok: boolean;
  error?: string;
  branch?: Branch;
  current?: { buildid: string; version: string; branch: string };
  builds: Build[];
}

export interface ChangelogEntry {
  version: string;
  buildid: string;
  branch: string;
  title: string;
  date: number;
  url: string;
  body: string;
  from_channel: string;
  found: boolean;
}

export interface Changelog {
  ok: boolean;
  error?: string;
  direction?: "upgrade" | "downgrade" | "current";
  from_version?: string;
  to_version?: string;
  series_change?: boolean;
  entries?: ChangelogEntry[];
  omitted?: number;
  notes_available?: boolean;
}

export interface Progress {
  status: UpdateStatus;
  percent: number;
  eta: number;
  version: string;
  buildid: string;
  failure: string;
  install: InstallState;
}

export const api = {
  getStatus: callable<[], LockStatus>("get_status"),
  setLocked: callable<[boolean], LockStatus>("set_locked"),
  installService: callable<[], LockStatus>("install_service"),
  uninstallService: callable<[], LockStatus>("uninstall_service"),
  listVersions: callable<[Branch, boolean], VersionList>("list_versions"),
  getChangelog: callable<[string, string], Changelog>("get_changelog"),
  refreshChangelogs: callable<[], boolean>("refresh_changelogs"),
  simulateInstall: callable<[string], { ok: boolean; output: string }>("simulate_install"),
  startInstall: callable<[string, string], { ok: boolean; error?: string }>("start_install"),
  getProgress: callable<[], Progress>("get_progress"),
  cancelInstall: callable<[], { ok: boolean; message: string }>("cancel_install"),
  reboot: callable<[], boolean>("reboot"),
  log: callable<[string, string], void>("log_frontend"),
};

export const BRANCH_LABEL: Record<string, string> = {
  stable: "Stable",
  beta: "Beta",
  preview: "Preview",
};

export function fmtDate(unix: number): string {
  if (!unix) return "";
  try {
    return new Date(unix * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  } catch {
    return "";
  }
}

/** 20261023.100 -> "October 23, 2026" (the date is encoded in the build id). */
export function buildDate(buildid: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(buildid);
  if (!m) return "";
  return fmtDate(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000);
}
