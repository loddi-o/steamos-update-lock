# 🔒 SteamOS Update Lock

Un **lucchetto per gli aggiornamenti di SteamOS**, più un plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) per gestirlo e uno **"store" delle versioni di SteamOS**, con le note di rilascio ufficiali e la possibilità di fare upgrade o downgrade a una build precisa.

Serve a non aggiornare SteamOS **per sbaglio**: con il lucchetto attivo, Steam non riesce né a controllare né a installare gli aggiornamenti di sistema.

> Il client Steam e i giochi continuano ad aggiornarsi normalmente. Il lucchetto riguarda **solo il sistema operativo**.

## Come funziona

Il blocco è un **servizio di sistema indipendente da Decky**. Funziona anche se Decky non è installato, è disattivato o si rompe dopo un aggiornamento. Il plugin è solo l'interfaccia grafica.

Il lucchetto è fatto di due livelli indipendenti. Entrambi stanno in `/etc`, che sopravvive agli aggiornamenti di SteamOS.

| Livello | File | Effetto |
|---|---|---|
| Policy D-Bus `mandatory` | `/etc/dbus-1/system.d/zz-steamos-update-lock.conf` | Nega a **tutti, root compreso**, i metodi `CheckForUpdates`, `StartUpdate`, `StartCustomUpdate`, `SwitchToBranch` e `SwitchToVariant` di `atomupd-daemon` |
| Regola polkit | `/etc/polkit-1/rules.d/00-steamos-update-lock.rules` | Risponde `NO` alle azioni di upgrade, downgrade e cambio canale di atomupd |

Il servizio `steamos-update-lock.service` gira a ogni avvio e riallinea i livelli allo stato salvato in `/etc/steamos-update-lock/state`. Se qualcosa rimuove o altera i file, al riavvio vengono ripristinati.

Restano permessi la lettura dell'elenco delle build (`GetBuilds`) e la pausa o l'annullamento di un aggiornamento già in corso.

## Plugin Decky

- **Notifica a ogni avvio**:
  - 🔒 *Aggiornamenti SteamOS bloccati* se il lucchetto funziona;
  - 🔓 *Aggiornamenti SteamOS attivi* se è disattivato;
  - ⚠️ se non è installato o va riparato.
- **Pannello rapido (QAM)**:
  - lo switch *Blocco aggiornamenti SteamOS*;
  - lo stato dei due livelli e del servizio, con il pulsante *Ripara*;
  - versione, build e canale attuali.
- **📦 Versioni SteamOS**:
  - schede *Stabile*, *Beta* e *Preview* con tutte le build pubblicate da Valve;
  - badge *Installata*, *Più recente*, *Upgrade* e *Downgrade*.
- **Dettaglio della versione**, in stile pagina aggiornamenti di SteamOS:
  - *"Cosa cambia rispetto a SteamOS X"*: le note cumulative di tutte le versioni intermedie;
  - per un downgrade, *"Cosa perderai"*;
  - le note vengono dagli annunci ufficiali Steam.
- **Installa questa versione / Esegui downgrade**:
  - il lucchetto viene sospeso **solo** per avviare quell'installazione e si ri-blocca appena parte il download;
  - in ogni caso si ri-blocca dopo 30 minuti o al riavvio;
  - durante l'installazione vedi la barra di avanzamento, poi il pulsante *Riavvia ora*;
  - con *Verifica file /etc* (`atomupd-manager simulate-update`) vedi quali file di `/etc` non verrebbero conservati.

## Installazione

### Plugin Decky (consigliato)

1. Scarica `steamos-update-lock-vX.Y.Z.zip` dalle [Release](https://github.com/loddi-o/steamos-update-lock/releases).
2. In Decky apri ⚙️ → *Sviluppatore* → *Installa plugin da ZIP*.
3. Al primo avvio il plugin installa da solo il servizio di sistema, in stato 🔒 **bloccato**.

Se disinstalli il plugin, il lucchetto **resta attivo**. Per toglierlo del tutto: `sudo update-lock uninstall`.

### Solo il lucchetto, senza Decky

```bash
git clone https://github.com/loddi-o/steamos-update-lock.git
cd steamos-update-lock
sudo ./scripts/install-lock.sh
```

## Uso da terminale

```bash
update-lock status                 # stato (anche --json)
sudo update-lock lock              # 🔒 blocca
sudo update-lock unlock            # 🔓 sblocca
sudo update-lock unlock --temporary 15   # sblocca per 15 minuti, poi si ri-blocca da solo
sudo update-lock enforce           # ripara i file secondo lo stato salvato
sudo update-lock uninstall         # rimuove tutto
```

La CLI si trova in `/etc/steamos-update-lock/update-lock`. L'installazione crea anche il link `~/.local/bin/update-lock`, ma solo se la cartella `~/.local/bin` esiste già.

## Sviluppo

```bash
scripts/build.sh          # test (CLI, backend, parser) + typecheck + bundle
sudo scripts/dev-install.sh   # copia in ~/homebrew/plugins e riavvia Decky
scripts/package.sh        # out/steamos-update-lock-vX.Y.Z.zip
```

I test della CLI girano su una radice finta (`UPDATE_LOCK_ROOT`) e non toccano il sistema.

## Avvertenze

- Il downgrade usa lo strumento ufficiale `atomupd-manager custom-update`. Valve lo supporta, ma tornare molto indietro (es. da 3.9 a 3.6) può dare problemi con impostazioni salvate da versioni più nuove.
- Testato su SteamOS 3.9 (Steam Deck). Le build elencate sono quelle della variante del tuo dispositivo.
- Progetto non ufficiale, non affiliato a Valve.

Licenza MIT.
