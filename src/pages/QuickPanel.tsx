import { toaster } from "@decky/api";
import {
  ButtonItem,
  Field,
  Navigation,
  PanelSection,
  PanelSectionRow,
  ProgressBarWithInfo,
  ToggleField,
} from "@decky/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { FaLock, FaLockOpen } from "react-icons/fa";
import { api, BRANCH_LABEL, LockStatus, Progress } from "../api";
import { ROUTE_STORE } from "../store";

const layer = (v: boolean | undefined, s: LockStatus) =>
  v ? "✅ attivo" : s.state === "locked" && !s.temporary_unlock ? "❌ assente" : "— non attivo";

export function QuickPanel() {
  const [st, setSt] = useState<LockStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<Progress | null>(null);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const s = await api.getStatus();
      if (!alive.current) return;
      setSt(s);
      if (s.install?.active || s.update_status === "in-progress" || s.update_status === "paused") {
        const p = await api.getProgress();
        if (alive.current) setProg(p);
      } else setProg(null);
    } catch (e) {
      void api.log("error", `getStatus: ${e}`);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const t = setInterval(refresh, 3000);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [refresh]);

  const toggle = async (locked: boolean) => {
    setBusy(true);
    try {
      const s = await api.setLocked(locked);
      setSt(s);
      toaster.toast({
        title: s.locked ? "🔒 Aggiornamenti SteamOS bloccati" : "🔓 Aggiornamenti SteamOS attivi",
        body: s.ok === false ? `Errore: ${s.message}` : s.locked ? "Il lucchetto è attivo." : "Il lucchetto è disattivato.",
        icon: s.locked ? <FaLock /> : <FaLockOpen />,
      });
    } finally {
      setBusy(false);
    }
  };

  const repair = async () => {
    setBusy(true);
    try {
      const s = await api.installService();
      setSt(s);
      toaster.toast({ title: s.ok ? "Servizio installato" : "Installazione fallita", body: s.message || "" });
    } finally {
      setBusy(false);
    }
  };

  if (!st) {
    return (
      <PanelSection>
        <PanelSectionRow>
          <Field label="Caricamento…" />
        </PanelSectionRow>
      </PanelSection>
    );
  }

  const locked = !!st.locked;
  const temp = !!st.temporary_unlock;
  const needsRepair = !st.installed || !st.service_enabled || !st.healthy;

  return (
    <>
      <PanelSection title="Lucchetto aggiornamenti">
        <PanelSectionRow>
          <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "6px 0 10px" }}>
            <div style={{ fontSize: 44, lineHeight: 1 }}>{temp ? "⏳" : locked ? "🔒" : "🔓"}</div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: locked ? "#59bf40" : "#e8a33d" }}>
                {temp ? "Sospeso per un'installazione" : locked ? "Aggiornamenti bloccati" : "Aggiornamenti attivi"}
              </div>
              <div style={{ fontSize: 12, opacity: 0.75 }}>
                {temp
                  ? "Si ri-blocca da solo appena parte l'installazione."
                  : locked
                    ? "SteamOS non può controllare né installare aggiornamenti."
                    : "SteamOS può aggiornarsi normalmente."}
              </div>
            </div>
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Blocco aggiornamenti SteamOS"
            description="Funziona anche se Decky non è installato o è disattivato."
            checked={st.state === "locked"}
            disabled={busy || !st.installed}
            onChange={toggle}
          />
        </PanelSectionRow>
        {needsRepair && (
          <PanelSectionRow>
            <ButtonItem layout="below" disabled={busy} onClick={repair}>
              {st.installed ? "⚠️ Ripara il servizio di blocco" : "Installa il servizio di blocco"}
            </ButtonItem>
          </PanelSectionRow>
        )}
      </PanelSection>

      {prog && (
        <PanelSection title="Installazione in corso">
          <PanelSectionRow>
            <ProgressBarWithInfo
              nProgress={prog.percent}
              indeterminate={prog.percent <= 0}
              sOperationText={`SteamOS ${prog.version || st.install?.version || ""}`}
              rtEstimatedCompletionTime={prog.eta || undefined}
            />
          </PanelSectionRow>
        </PanelSection>
      )}

      <PanelSection title="Sistema">
        <PanelSectionRow>
          <Field label="SteamOS" focusable>
            {st.os_version || "?"}
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Build" focusable>
            {st.buildid || "?"}
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Canale" focusable>
            {BRANCH_LABEL[st.branch || ""] || st.branch}
          </Field>
        </PanelSectionRow>
        {st.update_status === "successful" && (
          <PanelSectionRow>
            <Field
              label="⚠️ Aggiornamento in attesa"
              description="Un aggiornamento è già installato e verrà applicato al prossimo riavvio."
            />
          </PanelSectionRow>
        )}
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            onClick={() => {
              Navigation.Navigate(ROUTE_STORE);
              Navigation.CloseSideMenus();
            }}
          >
            📦 Versioni SteamOS (upgrade / downgrade)
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Stato del servizio">
        <PanelSectionRow>
          <Field label="Livello D-Bus" focusable>{layer(st.dbus_layer, st)}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Livello polkit" focusable>{layer(st.polkit_layer, st)}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Avvio automatico" focusable>{st.service_enabled ? "✅ abilitato" : "❌ disabilitato"}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Coerenza" focusable>{st.healthy ? "✅ OK" : "⚠️ da riparare"}</Field>
        </PanelSectionRow>
        {st.error && (
          <PanelSectionRow>
            <Field label="Errore" description={st.error} />
          </PanelSectionRow>
        )}
      </PanelSection>
    </>
  );
}
