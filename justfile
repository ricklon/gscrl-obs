# GSCRL broadcast station. Run `just` to list recipes.
#
# First time on a machine:  just setup
# Show day, one arena:      just stream 2
# Before a PR or publish:   just check
#
# Recipes use bash (Linux, macOS or WSL). They never print credentials or stream keys.

set shell := ["bash", "-euo", "pipefail", "-c"]

# Current event's OBS scene collections. Update both at each event transition.
event_dir := "events/clash-at-the-commons"
collection_prefix := "GSCRL_Clash_at_the_Commons_2026_Arena"

node_major := "22"
node_home := env("HOME") / ".local/share/gscrl-obs/node"
obs_flatpak := "com.obsproject.Studio"
env_file := "services/truefinals/.env"

# A per-user Node from `just install-node` wins over an older system Node.
export PATH := node_home / "bin" + ":" + env("PATH")
export COREPACK_ENABLE_DOWNLOAD_PROMPT := "0"

default:
    @just --list --unsorted

# ─── Setup (once per machine) ────────────────────────────────────────────────

# Install Node, OBS and live-service packages, create the .env template, then run doctor
setup: install-node install-obs install-live env
    @just doctor

# Install Node 22+ and pnpm for this user (no sudo), unless a new enough Node exists
install-node:
    #!/usr/bin/env bash
    set -euo pipefail
    if command -v node >/dev/null && node -e 'process.exit(+process.versions.node.split(".")[0] >= {{node_major}} ? 0 : 1)'; then
      echo "Node $(node --version) already at $(command -v node)"
    else
      case "$(uname -s)-$(uname -m)" in
        Linux-x86_64) platform=linux-x64 ;; Linux-aarch64) platform=linux-arm64 ;;
        Darwin-x86_64) platform=darwin-x64 ;; Darwin-arm64) platform=darwin-arm64 ;;
        *) echo "Unsupported platform $(uname -sm); install Node {{node_major}} yourself." >&2; exit 1 ;;
      esac
      base="https://nodejs.org/dist/latest-v{{node_major}}.x"
      tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
      curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
      file="$(grep -oE "node-v[0-9.]+-$platform\.tar\.gz" "$tmp/SHASUMS256.txt" | head -n1)"
      echo "Downloading $file from nodejs.org"
      curl -fsSL "$base/$file" -o "$tmp/$file"
      (cd "$tmp" && grep "  $file\$" SHASUMS256.txt | sha256sum -c --quiet -)
      rm -rf "{{node_home}}" && mkdir -p "{{node_home}}"
      tar -xzf "$tmp/$file" -C "{{node_home}}" --strip-components=1
      echo "Installed Node $("{{node_home}}/bin/node" --version) in {{node_home}}"
      echo "Recipes find it automatically. For your own shell, add {{node_home}}/bin to PATH."
    fi
    if ! command -v pnpm >/dev/null; then
      mkdir -p "{{node_home}}/bin"
      corepack enable --install-directory "{{node_home}}/bin" pnpm
    fi
    echo "pnpm $(pnpm --version)"

# Install OBS Studio for this user from Flathub, unless OBS is already installed
install-obs:
    #!/usr/bin/env bash
    set -euo pipefail
    if flatpak info {{obs_flatpak}} >/dev/null 2>&1 || command -v obs >/dev/null; then
      echo "OBS already installed"; exit 0
    fi
    command -v flatpak >/dev/null || { echo "Install flatpak or OBS from https://obsproject.com first." >&2; exit 1; }
    flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
    flatpak install --user -y --noninteractive flathub {{obs_flatpak}}

# Install live-service packages from the lockfile
install-live:
    npm run install:live

# Create services/truefinals/.env from the example (owner-only); fill in credentials yourself
env:
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ -f "{{env_file}}" ]]; then echo "{{env_file}} exists; leaving it alone"; exit 0; fi
    (umask 077 && cp services/truefinals/.env.example "{{env_file}}")
    echo "Created {{env_file}}. Open it and set TRUEFINALS_USER_ID and TRUEFINALS_API_KEY."

# ─── Show day ────────────────────────────────────────────────────────────────

# Check tools, credentials (presence only), brackets, OBS and running services
doctor:
    #!/usr/bin/env bash
    set -uo pipefail
    problems=0
    ok()   { printf '  \e[32mok\e[0m    %s\n' "$*"; }
    warn() { printf '  \e[33mwarn\e[0m  %s\n' "$*"; }
    bad()  { printf '  \e[31mfix\e[0m   %s\n' "$*"; problems=$((problems+1)); }
    echo "Tools"
    if command -v node >/dev/null && node -e 'process.exit(+process.versions.node.split(".")[0] >= {{node_major}} ? 0 : 1)'; then
      ok "node $(node --version)"; else bad "Node {{node_major}}+ missing: just install-node"; fi
    command -v pnpm >/dev/null && ok "pnpm $(pnpm --version)" || bad "pnpm missing: just install-node"
    [[ -d services/truefinals/node_modules ]] && ok "live-service packages installed" || bad "live-service packages missing: just install-live"
    if flatpak info {{obs_flatpak}} >/dev/null 2>&1; then ok "OBS (Flatpak) $(flatpak info {{obs_flatpak}} | awk '/Version:/{print $2}')"
    elif command -v obs >/dev/null; then ok "OBS ($(command -v obs))"
    else bad "OBS missing: just install-obs"; fi
    echo "Live service"
    if [[ ! -f "{{env_file}}" ]]; then bad "{{env_file}} missing: just env"
    else
      for key in TRUEFINALS_USER_ID TRUEFINALS_API_KEY; do
        grep -qE "^$key=.+" "{{env_file}}" && ok "$key is set" || bad "$key is empty in {{env_file}}"
      done
    fi
    if command -v node >/dev/null; then
      if msg="$(node -e 'const e=require("./config/event-catalog.cjs").loadEvent(); console.log(e.id + ": " + e.divisions.length + " brackets assigned")' 2>&1)"; then
        ok "$msg"; else bad "catalog: $msg (npm run setup:truefinals)"; fi
    fi
    echo "OBS"
    obs_dir="$("{{just_executable()}}" _obs-dir 2>/dev/null || true)"
    if [[ -n "$obs_dir" ]]; then
      if compgen -G "$obs_dir/basic/profiles/*/service.json" >/dev/null && \
         python3 -c 'import json,sys; sys.exit(0 if any(json.load(open(f)).get("settings",{}).get("key") for f in sys.argv[1:]) else 1)' "$obs_dir"/basic/profiles/*/service.json; then
        ok "a stream key is saved (Settings > Stream)"; else bad "no stream key saved: OBS Settings > Stream"; fi
      for arena in 1 2; do
        [[ -f "$obs_dir/basic/scenes/{{collection_prefix}}$arena.json" || -f "$obs_dir/basic/scenes/{{collection_prefix}}${arena}_Local.json" ]] \
          && ok "Arena $arena scenes imported" || warn "Arena $arena scenes not imported (just import $arena)"
      done
    fi
    echo "Running now"
    "{{just_executable()}}" status | sed 's/^/  /'
    echo
    (( problems == 0 )) && echo "Ready." || { echo "$problems item(s) to fix."; exit 1; }

# Show what is listening on the live (3000) and static (8010) ports
status:
    #!/usr/bin/env bash
    for spec in "live service|http://localhost:3000/api/event" "static preview|http://localhost:8010/"; do
      name="${spec%%|*}"; url="${spec#*|}"
      code="$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$url" || true)"
      [[ "$code" == 200 ]] && echo "up    $name  $url" || echo "down  $name  $url"
    done

# Serve static overlays at localhost:8010 (needed only by *_Local collections)
static:
    npm run dev

# Start the TrueFinals live service at localhost:3000. Only one copy may run per credentials.
live:
    #!/usr/bin/env bash
    set -euo pipefail
    if curl -s -m 2 -o /dev/null http://localhost:3000/api/event; then
      echo "A live service already answers on port 3000; not starting a second poller." >&2; exit 1
    fi
    npm run start:live

# Copy an arena's scene collection into OBS (variant: hosted|local). Keeps an existing copy unless force=force.
import arena variant="hosted" force="":
    #!/usr/bin/env bash
    set -euo pipefail
    src="$("{{just_executable()}}" _collection {{arena}} {{variant}})"
    obs_dir="$("{{just_executable()}}" _obs-dir)"
    dest="$obs_dir/basic/scenes/$(basename "$src")"
    if pgrep -x obs >/dev/null; then echo "Close OBS first, then run this again." >&2; exit 1; fi
    mkdir -p "$(dirname "$dest")"
    if [[ -f "$dest" && "{{force}}" != force ]]; then
      echo "Already imported: $(basename "$dest") (your camera and audio edits are kept)."
      echo "To replace it with the repository copy: just import {{arena}} {{variant}} force"
      exit 0
    fi
    [[ -f "$dest" ]] && cp "$dest" "$dest.bak-$(date +%Y%m%d-%H%M%S)" && echo "Backed up the previous copy."
    cp "$src" "$dest"
    echo "Imported $(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["name"])' "$src")"

# Open OBS on an arena's scene collection, importing it first if needed
obs arena variant="hosted":
    #!/usr/bin/env bash
    set -euo pipefail
    if pgrep -x obs >/dev/null; then echo "OBS is already running."; exit 0; fi
    "{{just_executable()}}" import {{arena}} {{variant}}
    name="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["name"])' "$("{{just_executable()}}" _collection {{arena}} {{variant}})")"
    if flatpak info {{obs_flatpak}} >/dev/null 2>&1; then cmd=(flatpak run {{obs_flatpak}}); else cmd=(obs); fi
    setsid -f "${cmd[@]}" --collection "$name" >/dev/null 2>&1
    echo "OBS opening on: $name"

# Run everything for one arena: live service, static server (local variant), and OBS. Ctrl-C stops the services.
stream arena variant="hosted":
    #!/usr/bin/env bash
    set -euo pipefail
    "{{just_executable()}}" _collection {{arena}} {{variant}} >/dev/null
    pids=()
    trap 'echo; echo "Stopping services..."; kill "${pids[@]}" 2>/dev/null || true; wait' EXIT INT TERM
    if curl -s -m 2 -o /dev/null http://localhost:3000/api/event; then
      echo "Live service already running on port 3000."
    elif grep -qE '^TRUEFINALS_API_KEY=.+' "{{env_file}}" 2>/dev/null; then
      npm run start:live & pids+=($!)
    else
      echo "No TrueFinals credentials in {{env_file}}: the Live Fight Bar is off. Use the Match Info (manual) scene."
    fi
    if [[ "{{variant}}" == local ]]; then
      if curl -s -m 2 -o /dev/null http://localhost:8010/; then echo "Static server already running on port 8010."
      else npm run dev & pids+=($!); fi
    fi
    "{{just_executable()}}" obs {{arena}} {{variant}}
    if (( ${#pids[@]} )); then echo "Services running. Press Ctrl-C to stop them."; wait; fi

# ─── Development ─────────────────────────────────────────────────────────────

# Regenerate event-config.js files after editing config/events.json
sync:
    npm run sync:events

# Run every check required before publishing
check:
    npm test
    npm run build:static

# ─── Helpers ─────────────────────────────────────────────────────────────────

[private]
_collection arena variant:
    #!/usr/bin/env bash
    set -euo pipefail
    case "{{variant}}" in hosted) suffix="" ;; local) suffix="_Local" ;; *) echo "variant must be hosted or local" >&2; exit 1 ;; esac
    file="{{event_dir}}/{{collection_prefix}}{{arena}}$suffix.json"
    [[ -f "$file" ]] || { echo "No scene collection for arena '{{arena}}': $file" >&2; exit 1; }
    echo "$file"

[private]
_obs-dir:
    #!/usr/bin/env bash
    set -euo pipefail
    if flatpak info {{obs_flatpak}} >/dev/null 2>&1; then echo "$HOME/.var/app/{{obs_flatpak}}/config/obs-studio"
    elif [[ "$(uname -s)" == Darwin ]]; then echo "$HOME/Library/Application Support/obs-studio"
    elif command -v obs >/dev/null; then echo "${XDG_CONFIG_HOME:-$HOME/.config}/obs-studio"
    else echo "OBS is not installed: just install-obs" >&2; exit 1; fi
