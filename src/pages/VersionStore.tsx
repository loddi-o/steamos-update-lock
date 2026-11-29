import { DialogButton, Field, Focusable, Navigation, SteamSpinner, Tabs } from "@decky/ui";
import { useEffect, useState } from "react";
import { api, Branch, BRANCH_LABEL, Build, buildDate, VersionList } from "../api";
import { ROUTE_DETAIL, selection } from "../store";

const BRANCHES: Branch[] = ["stable", "beta", "preview"];

export function Badge({ text, color }: { text: string; color: string }) {
  return (
    <span
      style={{
        display: "inline-block",
        padding: "1px 7px",
        marginLeft: 6,
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: 0.4,
        textTransform: "uppercase",
        color: "#0e141b",
        background: color,
        verticalAlign: "middle",
      }}
    >
      {text}
    </span>
  );
}

export function kindBadges(b: Build) {
  return (
    <>
      {b.kind === "current" && <Badge text="Installata" color="#59bf40" />}
      {b.latest && <Badge text="Più recente" color="#1a9fff" />}
      {b.kind === "upgrade" && <Badge text="Upgrade" color="#8fd0ff" />}
      {b.kind === "downgrade" && <Badge text="Downgrade" color="#e8a33d" />}
    </>
  );
}

const WARN: Record<Branch, string> = {
  stable: "Versioni ufficiali stabili, le stesse distribuite a tutti gli utenti.",
  beta: "⚠️ Versioni Beta: nuove funzioni ancora in prova, possono contenere bug.",
  preview: "⚠️ Versioni Preview: le più sperimentali, possono essere instabili.",
};

function BranchList({ branch, reloadKey }: { branch: Branch; reloadKey: number }) {
  const [data, setData] = useState<VersionList | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    api
      .listVersions(branch, reloadKey > 0)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setData({ ok: false, error: String(e), builds: [] }));
    return () => {
      alive = false;
    };
  }, [branch, reloadKey]);

  if (!data) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
        <SteamSpinner />
      </div>
    );
  }
  if (!data.ok) {
    return <Field label="Impossibile caricare le versioni" description={data.error} focusable />;
  }

  return (
    <div>
      <Field description={WARN[branch]} focusable={false} bottomSeparator="none" />
      {data.builds.length === 0 && <Field label="Nessuna versione disponibile in questo canale." focusable />}
      {data.builds.map((b) => (
        <Field
          key={b.buildid}
          focusable
          highlightOnFocus
          label={
            <span>
              <span style={{ fontSize: 17, fontWeight: 700 }}>SteamOS {b.version}</span>
              {kindBadges(b)}
            </span>
          }
          description={`Build ${b.buildid} · ${buildDate(b.buildid)}`}
          onActivate={() => open(b, branch)}
        >
          <span style={{ opacity: 0.6, fontSize: 13 }}>Dettagli ›</span>
        </Field>
      ))}
    </div>
  );
}

function open(b: Build, branch: Branch) {
  selection.build = b;
  selection.branch = branch;
  Navigation.Navigate(ROUTE_DETAIL);
}

export function VersionStore() {
  const [tab, setTab] = useState<Branch>(selection.tab);
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <div style={{ marginTop: 40, height: "calc(100% - 40px)", background: "#0e141b" }}>
      <Focusable
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 24px 0" }}
      >
        <div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>📦 Versioni SteamOS</div>
          <div style={{ fontSize: 13, opacity: 0.7 }}>
            Scegli una versione per vedere cosa cambia rispetto a quella installata.
          </div>
        </div>
        <DialogButton style={{ width: "auto", minWidth: 0, padding: "6px 16px" }} onClick={() => setReloadKey((k) => k + 1)}>
          Aggiorna elenco
        </DialogButton>
      </Focusable>
      <div style={{ height: "calc(100% - 70px)" }}>
        <Tabs
          activeTab={tab}
          onShowTab={(id: string) => {
            setTab(id as Branch);
            selection.tab = id as Branch;
          }}
          tabs={BRANCHES.map((b) => ({
            id: b,
            title: BRANCH_LABEL[b],
            content: <BranchList branch={b} reloadKey={reloadKey} />,
          }))}
        />
      </div>
    </div>
  );
}
