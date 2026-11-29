import { toaster } from "@decky/api";
import {
  ButtonItem,
  ConfirmModal,
  Field,
  Navigation,
  PanelSection,
  PanelSectionRow,
  ProgressBarWithInfo,
  showModal,
  ToggleField,
} from "@decky/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { FaLock, FaLockOpen } from "react-icons/fa";
import { api, BRANCH_LABEL, LockStatus, Progress } from "../api";
import { ROUTE_STORE } from "../store";

const layer = (v: boolean | null | undefined, s: LockStatus) =>
  v ? "✅ active" : s.state === "locked" && !s.temporary_unlock ? "❌ missing" : "— inactive";

export function QuickPanel() {
  const [st, setSt] = useState<LockStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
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

  const run = async (what: string, fn: () => Promise<LockStatus>) => {
    setBusy(what);
    try {
      const s = await fn();
      if (alive.current) setSt(s);
      return s;
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const toggle = async (locked: boolean) => {
    const s = await run("toggle", () => api.setLocked(locked));
    toaster.toast({
      title: s.locked ? "🔒 SteamOS updates locked" : "🔓 SteamOS updates enabled",
      body: s.ok === false ? `Error: ${s.message}` : s.locked ? "The lock is on." : "The lock is off.",
      icon: s.locked ? <FaLock /> : <FaLockOpen />,
    });
  };

  const install = async () => {
    const s = await run("install", () => api.installService());
    toaster.toast({
      title: s.ok ? (s.locked ? "🔒 Lock service installed" : "Lock service repaired") : "❌ Installation failed",
      body: s.ok ? (s.locked ? "SteamOS updates are now blocked." : "The service is in place.") : s.message || "",
      icon: s.ok && s.locked ? <FaLock /> : <FaLockOpen />,
    });
  };

  const uninstall = () =>
    showModal(
      <ConfirmModal
        strTitle="Uninstall the lock service?"
        strDescription={
          <div>
            <div style={{ marginBottom: 6 }}>
              This removes the system service and both lock layers. SteamOS will be able to check for and install
              updates again.
            </div>
            <div>You can install it again from here at any time.</div>
          </div>
        }
        strOKButtonText="Uninstall"
        strCancelButtonText="Cancel"
        onOK={async () => {
          const s = await run("uninstall", () => api.uninstallService());
          toaster.toast({
            title: s.ok ? "🔓 Lock service uninstalled" : "❌ Uninstall failed",
            body: s.ok ? "SteamOS updates are allowed again." : s.message || "",
            icon: <FaLockOpen />,
          });
        }}
      />
    );

  if (!st) {
    return (
      <PanelSection>
        <PanelSectionRow>
          <Field label="Loading…" />
        </PanelSectionRow>
      </PanelSection>
    );
  }

  const storeButton = (
    <PanelSectionRow>
      <ButtonItem
        layout="below"
        onClick={() => {
          Navigation.Navigate(ROUTE_STORE);
          Navigation.CloseSideMenus();
        }}
      >
        📦 SteamOS versions (upgrade / downgrade)
      </ButtonItem>
    </PanelSectionRow>
  );

  // ---------------------------------------------------------------- first run: service not installed
  if (!st.installed) {
    return (
      <>
        <PanelSection title="Set up">
          <PanelSectionRow>
            <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "6px 0 10px" }}>
              <div style={{ fontSize: 44, lineHeight: 1 }}>🔓</div>
              <div>
                <div style={{ fontSize: 17, fontWeight: 700, color: "#e8a33d" }}>Updates are not locked</div>
                <div style={{ fontSize: 12, opacity: 0.75 }}>The lock service is not installed yet.</div>
              </div>
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <Field
              focusable
              description="Installs a small system service that blocks SteamOS updates. It keeps working even if Decky is uninstalled or disabled, and survives SteamOS updates. You can turn it off or uninstall it from here at any time."
            />
          </PanelSectionRow>
          <PanelSectionRow>
            <ButtonItem layout="below" disabled={!!busy} onClick={install}>
              {busy === "install" ? "Installing…" : "🔒 Install lock service and lock updates"}
            </ButtonItem>
          </PanelSectionRow>
          {st.error && (
            <PanelSectionRow>
              <Field label="Error" description={st.error} focusable />
            </PanelSectionRow>
          )}
        </PanelSection>
        <PanelSection title="System">
          <PanelSectionRow>
            <Field label="SteamOS" focusable>{st.os_version || "?"}</Field>
          </PanelSectionRow>
          {storeButton}
        </PanelSection>
      </>
    );
  }

  // ---------------------------------------------------------------- normal view
  const locked = !!st.locked;
  const temp = !!st.temporary_unlock;
  const needsRepair = !st.service_enabled || !st.healthy;
  const outdated = !!st.bundled_version && !!st.tool_version && st.bundled_version !== st.tool_version;

  return (
    <>
      <PanelSection title="Update lock">
        <PanelSectionRow>
          <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "6px 0 10px" }}>
            <div style={{ fontSize: 44, lineHeight: 1 }}>{temp ? "⏳" : locked ? "🔒" : "🔓"}</div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: locked ? "#59bf40" : "#e8a33d" }}>
                {temp ? "Suspended for an install" : locked ? "Updates locked" : "Updates enabled"}
              </div>
              <div style={{ fontSize: 12, opacity: 0.75 }}>
                {temp
                  ? "It re-locks as soon as the install starts."
                  : locked
                    ? "SteamOS can't check for or install updates."
                    : "SteamOS can update normally."}
              </div>
            </div>
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Lock SteamOS updates"
            description="Works even when Decky is not installed or disabled."
            checked={st.state === "locked"}
            disabled={!!busy}
            onChange={toggle}
          />
        </PanelSectionRow>
        {needsRepair && (
          <PanelSectionRow>
            <ButtonItem layout="below" disabled={!!busy} onClick={install}>
              {busy === "install" ? "Repairing…" : "⚠️ Repair the lock service"}
            </ButtonItem>
          </PanelSectionRow>
        )}
      </PanelSection>

      {prog && (
        <PanelSection title="Installing SteamOS">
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

      <PanelSection title="System">
        <PanelSectionRow>
          <Field label="SteamOS" focusable>{st.os_version || "?"}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Build" focusable>{st.buildid || "?"}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Channel" focusable>{BRANCH_LABEL[st.branch || ""] || st.branch}</Field>
        </PanelSectionRow>
        {st.update_status === "successful" && (
          <PanelSectionRow>
            <Field
              focusable
              label="⚠️ Update pending"
              description="An update is already installed and will be applied on the next reboot."
            />
          </PanelSectionRow>
        )}
        {storeButton}
      </PanelSection>

      <PanelSection title="Lock service">
        <PanelSectionRow>
          <Field label="D-Bus layer" focusable>{layer(st.dbus_layer, st)}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="polkit layer" focusable>{layer(st.polkit_layer, st)}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Start at boot" focusable>{st.service_enabled ? "✅ enabled" : "❌ disabled"}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Consistency" focusable>{st.healthy ? "✅ OK" : "⚠️ needs repair"}</Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="Service version" focusable>
            {st.tool_version}
            {outdated ? ` → ${st.bundled_version}` : ""}
          </Field>
        </PanelSectionRow>
        {!needsRepair && (
          <PanelSectionRow>
            <ButtonItem layout="below" disabled={!!busy} onClick={install}>
              {busy === "install" ? "Reinstalling…" : outdated ? "Update lock service" : "Reinstall / repair service"}
            </ButtonItem>
          </PanelSectionRow>
        )}
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={!!busy || !!st.install?.active} onClick={uninstall}>
            {busy === "uninstall" ? "Uninstalling…" : "🗑️ Uninstall lock service"}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field
            focusable
            description="Removing the Decky plugin keeps the lock active (it does not depend on Decky). Uninstall the service here first if you want it gone."
          />
        </PanelSectionRow>
        {st.error && (
          <PanelSectionRow>
            <Field label="Error" description={st.error} focusable />
          </PanelSectionRow>
        )}
      </PanelSection>
    </>
  );
}
