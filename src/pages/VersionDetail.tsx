import { toaster } from "@decky/api";
import {
  ConfirmModal,
  DialogButton,
  Field,
  Focusable,
  Navigation,
  ProgressBarWithInfo,
  showModal,
  SteamSpinner,
} from "@decky/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, BRANCH_LABEL, buildDate, Changelog, fmtDate, LockStatus, Progress } from "../api";
import { BBCode } from "../bbcode";
import { selection } from "../store";
import { kindBadges } from "./VersionStore";

const DIRECTION_TITLE = {
  upgrade: (from: string) => `What's new compared to SteamOS ${from}`,
  downgrade: (from: string) => `What you'll lose going back from SteamOS ${from}`,
  current: () => "Release notes of the installed version",
};

const PHASE_TEXT: Record<string, string> = {
  starting: "Starting the installation…",
  running: "Downloading and installing…",
  done: "Installation complete: reboot to use the new version.",
  failed: "Installation failed",
  cancelled: "Installation cancelled",
};

export function VersionDetail() {
  const build = selection.build;
  const branch = selection.branch;
  const [log, setLog] = useState<Changelog | null>(null);
  const [st, setSt] = useState<LockStatus | null>(null);
  const [prog, setProg] = useState<Progress | null>(null);
  const [sim, setSim] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    if (build) {
      api
        .getChangelog(build.buildid, branch)
        .then((c) => alive.current && setLog(c))
        .catch((e) => alive.current && setLog({ ok: false, error: String(e) }));
    }
    void api.getStatus().then((s) => alive.current && setSt(s));
    return () => {
      alive.current = false;
    };
  }, [build?.buildid, branch]);

  const poll = useCallback(async () => {
    const p = await api.getProgress();
    if (!alive.current) return;
    setProg(p.install.active || p.install.phase !== "idle" || p.status === "in-progress" ? p : null);
  }, []);

  useEffect(() => {
    void poll();
    const t = setInterval(poll, 1500);
    return () => clearInterval(t);
  }, [poll]);

  if (!build) {
    return (
      <div style={{ marginTop: 40, padding: 24 }}>
        <Field label="No version selected" focusable />
      </div>
    );
  }

  const isCurrent = build.kind === "current";
  const installing = !!prog && (prog.install.active || prog.status === "in-progress" || prog.status === "paused");
  const thisInstall = prog?.install.buildid === build.buildid;

  const confirmInstall = () => {
    const down = build.kind === "downgrade";
    const lines = [
      `SteamOS ${build.version} (build ${build.buildid}, ${BRANCH_LABEL[branch]} channel) will be installed.`,
      down ? "⚠️ This is a DOWNGRADE to an older version. Your games and data stay, but some settings may not be compatible." : "",
      log?.series_change ? "⚠️ The major SteamOS series changes: this is a big jump." : "",
      branch !== "stable" ? "⚠️ This is not a stable release." : "",
      st?.state === "locked"
        ? "🔒 The lock is suspended only to start THIS installation and re-locks right after."
        : "",
      "The download can take several minutes; a reboot is needed at the end.",
    ].filter(Boolean);
    showModal(
      <ConfirmModal
        strTitle={`${down ? "Downgrade to" : "Install"} SteamOS ${build.version}?`}
        strDescription={
          <div>
            {lines.map((l, i) => (
              <div key={i} style={{ marginBottom: 6 }}>{l}</div>
            ))}
          </div>
        }
        strOKButtonText={down ? "Downgrade" : "Install"}
        strCancelButtonText="Cancel"
        onOK={async () => {
          const r = await api.startInstall(build.buildid, branch);
          if (!r.ok) toaster.toast({ title: "❌ Installation not started", body: r.error || "" });
          else toaster.toast({ title: `⬇️ Installing SteamOS ${build.version}`, body: "The lock stays active for any other attempt." });
          void poll();
        }}
      />
    );
  };

  const simulate = async () => {
    setSimBusy(true);
    setSim(null);
    try {
      const r = await api.simulateInstall(build.buildid);
      setSim(r.output || (r.ok ? "No issues found." : "Simulation failed."));
    } finally {
      setSimBusy(false);
    }
  };

  const confirmReboot = () =>
    showModal(
      <ConfirmModal
        strTitle="Reboot now?"
        strDescription="The system will reboot to apply the new SteamOS version."
        strOKButtonText="Reboot"
        strCancelButtonText="Later"
        onOK={() => void api.reboot()}
      />
    );

  return (
    <div style={{ marginTop: 40, height: "calc(100% - 40px)", overflowY: "scroll", background: "#0e141b" }}>
      <div style={{ padding: "16px 28px 40px", maxWidth: 980 }}>
        {/* header in the style of the SteamOS update page */}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16 }}>
          <div>
            <div style={{ fontSize: 13, opacity: 0.6, textTransform: "uppercase", letterSpacing: 1 }}>
              {BRANCH_LABEL[branch]} channel
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1 }}>
              SteamOS {build.version}
              {kindBadges(build)}
            </div>
            <div style={{ fontSize: 13, opacity: 0.7, marginTop: 4 }}>
              Build {build.buildid} · {buildDate(build.buildid)}
              {st?.os_version && ` · installed: ${st.os_version}`}
            </div>
          </div>
        </div>

        <Focusable style={{ display: "flex", gap: 10, margin: "16px 0 8px", flexWrap: "wrap" }}>
          {!isCurrent && (
            <DialogButton
              style={{ width: "auto", minWidth: 220, background: build.kind === "downgrade" ? "#b5651d" : "#1a9fff", color: "#fff" }}
              disabled={installing}
              onClick={confirmInstall}
            >
              {build.kind === "downgrade" ? "⬇️ Downgrade to this version" : "⬆️ Install this version"}
            </DialogButton>
          )}
          {!isCurrent && (
            <DialogButton style={{ width: "auto", minWidth: 0 }} disabled={simBusy || installing} onClick={simulate}>
              {simBusy ? "Checking…" : "Check /etc files"}
            </DialogButton>
          )}
          <DialogButton style={{ width: "auto", minWidth: 0 }} onClick={() => Navigation.NavigateBack()}>
            Back
          </DialogButton>
        </Focusable>

        {sim !== null && (
          <Focusable onActivate={() => {}} style={{ margin: "8px 0", padding: 10, background: "#ffffff0d", borderRadius: 6 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Check result (/etc files that would not be preserved)</div>
            <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: 0, opacity: 0.85 }}>{sim}</pre>
          </Focusable>
        )}

        {prog && (
          <div style={{ margin: "12px 0", padding: 12, background: "#ffffff0d", borderRadius: 6 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>
              {PHASE_TEXT[prog.install.phase] || (prog.status === "in-progress" ? PHASE_TEXT.running : prog.status)}
              {!thisInstall && prog.install.version && ` (SteamOS ${prog.install.version})`}
            </div>
            {installing && (
              <ProgressBarWithInfo
                nProgress={prog.percent}
                indeterminate={prog.percent <= 0}
                sOperationText={`${Math.round(prog.percent)}%`}
                rtEstimatedCompletionTime={prog.eta || undefined}
              />
            )}
            {prog.install.error && (
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, opacity: 0.8 }}>{prog.install.error}</pre>
            )}
            <Focusable style={{ display: "flex", gap: 10, marginTop: 8 }}>
              {installing && (
                <DialogButton style={{ width: "auto", minWidth: 0 }} onClick={() => void api.cancelInstall().then(poll)}>
                  Cancel installation
                </DialogButton>
              )}
              {(prog.install.phase === "done" || prog.status === "successful") && (
                <DialogButton style={{ width: "auto", minWidth: 0, background: "#59bf40", color: "#0e141b" }} onClick={confirmReboot}>
                  🔄 Reboot now
                </DialogButton>
              )}
            </Focusable>
          </div>
        )}

        <div style={{ height: 1, background: "#ffffff1f", margin: "14px 0" }} />

        {!log && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: 20 }}>
            <SteamSpinner style={{ width: 40, height: 40 }} />
            <span>Loading release notes…</span>
          </div>
        )}
        {log && !log.ok && <Field label="Release notes not available" description={log.error} focusable />}
        {log?.ok && (
          <>
            <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 4 }}>
              {DIRECTION_TITLE[log.direction || "current"](log.from_version || "")}
            </div>
            {log.direction === "downgrade" && (
              <div style={{ fontSize: 13, color: "#e8a33d", marginBottom: 6 }}>
                These are the changes of the versions that will be removed.
              </div>
            )}
            {!log.notes_available && (
              <Field
                label="Could not download the release notes"
                description="Check your connection: they are read from the official Steam announcements."
                focusable
              />
            )}
            {(log.entries || []).map((e) => (
              <div key={e.buildid} style={{ marginTop: 18 }}>
                <Focusable onActivate={() => {}} style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ fontSize: 22, fontWeight: 800, color: "#fff" }}>SteamOS {e.version}</div>
                  <div style={{ fontSize: 13, opacity: 0.6 }}>
                    {e.found ? `${e.title} · ${fmtDate(e.date)}` : `build ${e.buildid}`}
                    {e.found && e.from_channel && e.from_channel !== e.branch && ` · notes from the ${BRANCH_LABEL[e.from_channel] || e.from_channel} channel`}
                  </div>
                </Focusable>
                <div style={{ marginTop: 6 }}>
                  {e.found ? (
                    <BBCode source={e.body} />
                  ) : (
                    <Field description="No release notes were published for this build." focusable />
                  )}
                </div>
              </div>
            ))}
            {!!log.omitted && (
              <Field
                description={`…and ${log.omitted} more intermediate versions not shown.`}
                focusable
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
