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
  upgrade: (from: string) => `Cosa cambia rispetto a SteamOS ${from}`,
  downgrade: (from: string) => `Cosa perderai tornando indietro da SteamOS ${from}`,
  current: () => "Note di rilascio della versione installata",
};

const PHASE_TEXT: Record<string, string> = {
  starting: "Avvio dell'installazione…",
  running: "Download e installazione in corso…",
  done: "Installazione completata: riavvia per usare la nuova versione.",
  failed: "Installazione fallita",
  cancelled: "Installazione annullata",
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
        <Field label="Nessuna versione selezionata" focusable />
      </div>
    );
  }

  const isCurrent = build.kind === "current";
  const installing = !!prog && (prog.install.active || prog.status === "in-progress" || prog.status === "paused");
  const thisInstall = prog?.install.buildid === build.buildid;

  const confirmInstall = () => {
    const down = build.kind === "downgrade";
    const lines = [
      `Verrà installata SteamOS ${build.version} (build ${build.buildid}, canale ${BRANCH_LABEL[branch]}).`,
      down ? "⚠️ È un DOWNGRADE: torni a una versione più vecchia. I tuoi giochi e dati restano, ma alcune impostazioni potrebbero non essere compatibili." : "",
      log?.series_change ? "⚠️ Cambia la serie principale di SteamOS: è un salto importante." : "",
      branch !== "stable" ? "⚠️ Non è una versione stabile." : "",
      st?.state === "locked"
        ? "🔒 Il lucchetto verrà sospeso solo per avviare QUESTA installazione e si ri-bloccherà subito dopo."
        : "",
      "Il download può richiedere diversi minuti; al termine serve un riavvio.",
    ].filter(Boolean);
    showModal(
      <ConfirmModal
        strTitle={`${down ? "Downgrade" : "Installa"} SteamOS ${build.version}?`}
        strDescription={
          <div>
            {lines.map((l, i) => (
              <div key={i} style={{ marginBottom: 6 }}>{l}</div>
            ))}
          </div>
        }
        strOKButtonText={down ? "Esegui downgrade" : "Installa"}
        strCancelButtonText="Annulla"
        onOK={async () => {
          const r = await api.startInstall(build.buildid, branch);
          if (!r.ok) toaster.toast({ title: "❌ Installazione non avviata", body: r.error || "" });
          else toaster.toast({ title: `⬇️ Installazione di SteamOS ${build.version} avviata`, body: "Il lucchetto resta attivo per ogni altro tentativo." });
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
      setSim(r.output || (r.ok ? "Nessun problema rilevato." : "Simulazione non riuscita."));
    } finally {
      setSimBusy(false);
    }
  };

  const confirmReboot = () =>
    showModal(
      <ConfirmModal
        strTitle="Riavviare ora?"
        strDescription="Il sistema si riavvierà per applicare la nuova versione di SteamOS."
        strOKButtonText="Riavvia"
        strCancelButtonText="Più tardi"
        onOK={() => void api.reboot()}
      />
    );

  return (
    <div style={{ marginTop: 40, height: "calc(100% - 40px)", overflowY: "scroll", background: "#0e141b" }}>
      <div style={{ padding: "16px 28px 40px", maxWidth: 980 }}>
        {/* intestazione in stile pagina aggiornamenti SteamOS */}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16 }}>
          <div>
            <div style={{ fontSize: 13, opacity: 0.6, textTransform: "uppercase", letterSpacing: 1 }}>
              Canale {BRANCH_LABEL[branch]}
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1 }}>
              SteamOS {build.version}
              {kindBadges(build)}
            </div>
            <div style={{ fontSize: 13, opacity: 0.7, marginTop: 4 }}>
              Build {build.buildid} · {buildDate(build.buildid)}
              {st?.os_version && ` · installata: ${st.os_version}`}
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
              {build.kind === "downgrade" ? "⬇️ Esegui downgrade a questa versione" : "⬆️ Installa questa versione"}
            </DialogButton>
          )}
          {!isCurrent && (
            <DialogButton style={{ width: "auto", minWidth: 0 }} disabled={simBusy || installing} onClick={simulate}>
              {simBusy ? "Verifica in corso…" : "Verifica file /etc"}
            </DialogButton>
          )}
          <DialogButton style={{ width: "auto", minWidth: 0 }} onClick={() => Navigation.NavigateBack()}>
            Indietro
          </DialogButton>
        </Focusable>

        {sim !== null && (
          <Focusable onActivate={() => {}} style={{ margin: "8px 0", padding: 10, background: "#ffffff0d", borderRadius: 6 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Risultato verifica (file /etc che non verrebbero conservati)</div>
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
                  Annulla installazione
                </DialogButton>
              )}
              {(prog.install.phase === "done" || prog.status === "successful") && (
                <DialogButton style={{ width: "auto", minWidth: 0, background: "#59bf40", color: "#0e141b" }} onClick={confirmReboot}>
                  🔄 Riavvia ora
                </DialogButton>
              )}
            </Focusable>
          </div>
        )}

        <div style={{ height: 1, background: "#ffffff1f", margin: "14px 0" }} />

        {!log && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: 20 }}>
            <SteamSpinner style={{ width: 40, height: 40 }} />
            <span>Carico le note di rilascio…</span>
          </div>
        )}
        {log && !log.ok && <Field label="Note di rilascio non disponibili" description={log.error} focusable />}
        {log?.ok && (
          <>
            <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 4 }}>
              {DIRECTION_TITLE[log.direction || "current"](log.from_version || "")}
            </div>
            {log.direction === "downgrade" && (
              <div style={{ fontSize: 13, color: "#e8a33d", marginBottom: 6 }}>
                Queste sono le novità delle versioni che verranno rimosse.
              </div>
            )}
            {!log.notes_available && (
              <Field
                label="Impossibile scaricare le note di rilascio"
                description="Controlla la connessione: vengono lette dagli annunci ufficiali di Steam."
                focusable
              />
            )}
            {(log.entries || []).map((e) => (
              <div key={e.buildid} style={{ marginTop: 18 }}>
                <Focusable onActivate={() => {}} style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ fontSize: 22, fontWeight: 800, color: "#fff" }}>SteamOS {e.version}</div>
                  <div style={{ fontSize: 13, opacity: 0.6 }}>
                    {e.found ? `${e.title} · ${fmtDate(e.date)}` : `build ${e.buildid}`}
                    {e.found && e.from_channel && e.from_channel !== e.branch && ` · note dal canale ${BRANCH_LABEL[e.from_channel] || e.from_channel}`}
                  </div>
                </Focusable>
                <div style={{ marginTop: 6 }}>
                  {e.found ? (
                    <BBCode source={e.body} />
                  ) : (
                    <Field description="Nessuna nota di rilascio pubblicata per questa build." focusable />
                  )}
                </div>
              </div>
            ))}
            {!!log.omitted && (
              <Field
                description={`…e altre ${log.omitted} versioni intermedie non mostrate.`}
                focusable
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
