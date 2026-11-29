# 🔒 SteamOS Update Lock

A **padlock for SteamOS system updates**, plus a [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) plugin to manage it and a **SteamOS version store** with the official release notes and upgrade/downgrade to a specific build.

It exists so you never update SteamOS **by accident**. While the lock is on, Steam can neither check for nor install system updates.

> The Steam client and your games keep updating normally. The lock only affects **the operating system**.

**Everything can be done from the plugin: no terminal needed.** Install the plugin, open it, press *Install lock service*, and you're done. Turning the lock on or off, repairing it and uninstalling it are all buttons in the plugin.

## How it works

The lock is a **system service that does not depend on Decky**. It keeps working if Decky is uninstalled, disabled or broken by an update. The plugin is only the user interface.

The lock has two independent layers. Both live in `/etc`, which survives SteamOS updates.

| Layer | File | Effect |
|---|---|---|
| `mandatory` D-Bus policy | `/etc/dbus-1/system.d/zz-steamos-update-lock.conf` | Denies **everyone, root included**, the `atomupd-daemon` methods `CheckForUpdates`, `StartUpdate`, `StartCustomUpdate`, `SwitchToBranch` and `SwitchToVariant` |
| polkit rule | `/etc/polkit-1/rules.d/00-steamos-update-lock.rules` | Answers `NO` to atomupd's upgrade, downgrade and channel-switch actions |

`steamos-update-lock.service` runs on every boot and re-applies the layers according to the state saved in `/etc/steamos-update-lock/state`. If something deletes or changes the files, they are restored on the next boot.

Still allowed: reading the list of builds (`GetBuilds`), and pausing or cancelling an update that is already running.

## The Decky plugin

- **First run**: a setup screen with one button, *Install lock service and lock updates*.
- **Toast on every start**:
  - 🔒 *SteamOS updates locked* when the lock is working;
  - 🔓 *SteamOS updates enabled* when it is off;
  - 🔓/⚠️ when it is not installed or needs repair.
- **Quick Access panel**:
  - the *Lock SteamOS updates* switch;
  - current version, build and channel;
  - the status of both layers and of the boot service.
- **Service management**: *Install*, *Repair / reinstall*, *Update* (when the plugin ships a newer service) and *Uninstall*, all from the panel.
- **📦 SteamOS versions**:
  - *Stable*, *Beta* and *Preview* tabs with every build published by Valve;
  - *Installed*, *Latest*, *Upgrade* and *Downgrade* badges.
- **Version details**, in the style of the SteamOS update page:
  - *"What's new compared to SteamOS X"*: cumulative notes for every version in between;
  - for a downgrade, *"What you'll lose"*;
  - the notes come from the official Steam announcements.
- **Install this version / Downgrade**:
  - the lock is suspended **only** to start that install and re-locks as soon as the download starts;
  - in any case it re-locks after 30 minutes or at reboot;
  - you get a progress bar during the install, then a *Reboot now* button;
  - *Check /etc files* (`atomupd-manager simulate-update`) shows which `/etc` files would not be preserved.

## Installation

### Decky plugin (recommended)

1. Download `steamos-update-lock-vX.Y.Z.zip` from the [Releases](https://github.com/loddi-o/steamos-update-lock/releases).
2. In Decky open ⚙️ → *Developer* → *Install plugin from ZIP*.
3. Open **SteamOS Update Lock** in the Quick Access Menu and press **🔒 Install lock service and lock updates**.

To remove everything, first press **🗑️ Uninstall lock service** in the plugin, then uninstall the plugin from Decky.

If you uninstall only the plugin, the lock **stays active**. That is on purpose, so the lock never depends on Decky. Reinstall the plugin to manage it again.

### Lock only, without Decky

```bash
git clone https://github.com/loddi-o/steamos-update-lock.git
cd steamos-update-lock
sudo ./scripts/install-lock.sh
```

## Command line (optional)

```bash
update-lock status                       # status (also --json)
sudo update-lock lock                    # 🔒 lock
sudo update-lock unlock                  # 🔓 unlock
sudo update-lock unlock --temporary 15   # unlock for 15 minutes, then re-lock by itself
sudo update-lock enforce                 # repair the files according to the saved state
sudo update-lock uninstall               # remove everything
```

The CLI is installed at `/etc/steamos-update-lock/update-lock`. Installing also creates the symlink `~/.local/bin/update-lock`, but only if `~/.local/bin` already exists.

## Development

```bash
scripts/build.sh              # tests (CLI, backend, parser) + typecheck + bundle
sudo scripts/dev-install.sh   # copy into ~/homebrew/plugins and restart Decky
scripts/package.sh            # out/steamos-update-lock-vX.Y.Z.zip
```

The CLI tests run on a fake root (`UPDATE_LOCK_ROOT`) and never touch the real system.

## Caveats

- Downgrades use Valve's own `atomupd-manager custom-update` tool. Going far back (e.g. 3.9 → 3.6) can cause trouble with settings written by newer versions.
- Tested on SteamOS 3.9 (Steam Deck). The builds listed are the ones for your device's variant.
- Unofficial project, not affiliated with Valve.

MIT License.
