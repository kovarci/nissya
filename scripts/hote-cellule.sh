#!/usr/bin/env bash
# Hôte GPU pour nissya : à coller dans une cellule de notebook (%%bash) ou à lancer dans un terminal (bash hote-cellule.sh).
# Détecte la VRAM, choisit un modèle GGUF qui y tient, lance llama-server avec une clé générée (--api-key),
# ouvre un tunnel sans compte (cloudflared « quick tunnel ») puis affiche la commande "host add" à copier
# sur la machine de nissya. La clé n'est écrite dans aucun fichier : elle n'existe que dans les arguments du serveur
# et dans l'affichage final. Le serveur et le tunnel restent en tâche de fond après la fin de la cellule.
# Variables facultatives : HOTE_NOM (gpu), HOTE_DIR (~/nissya-hote), HOTE_PORT (18080).
set -euo pipefail

NOM="${HOTE_NOM:-gpu}"; DIR="${HOTE_DIR:-${HOME:-/tmp}/nissya-hote}"; PORT="${HOTE_PORT:-18080}"
mkdir -p "$DIR"; cd "$DIR"
dire() { printf '[host] %s\n' "$*"; }
die() { printf '[host] error: %s\n' "$*" >&2; exit 1; }
# Le nom finit dans la commande affichée à copier : celui qu'accepte "host add", rien d'autre.
[[ "$NOM" =~ ^[A-Za-z0-9][A-Za-z0-9_-]{0,30}$ ]] || die "HOTE_NOM refused: $NOM (letters, digits, - and _, 31 characters at most)"
PIDS=""; OK=0
trap '[ "$OK" = 1 ] || for p in $PIDS; do kill "$p" 2>/dev/null || true; done' EXIT

# --- 1. VRAM et modèle : total des GPU en Mio -> dépôt|fichier|alias|contexte|taille en Mo
VRAM="$(nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>/dev/null | awk '{s+=$1} END {if (NR) print s+0}' || true)"
case "$VRAM" in ''|*[!0-9]*|0) die "no NVIDIA GPU detected (nvidia-smi missing or silent): choose a notebook with a GPU" ;; esac
choisir() {
  if   [ "$1" -lt 3800 ];  then return 1
  elif [ "$1" -lt 7000 ];  then echo "unsloth/gemma-4-E2B-it-GGUF|gemma-4-E2B-it-Q4_K_M.gguf|gemma-4-e2b-it|8192|3110"
  elif [ "$1" -lt 11000 ]; then echo "unsloth/gemma-4-E4B-it-GGUF|gemma-4-E4B-it-Q4_K_M.gguf|gemma-4-e4b-it|8192|4980"
  elif [ "$1" -lt 22000 ]; then echo "unsloth/gemma-4-12b-it-GGUF|gemma-4-12b-it-Q4_K_M.gguf|gemma-4-12b-it|16384|7120"
  elif [ "$1" -lt 36000 ]; then echo "unsloth/gemma-4-26B-A4B-it-GGUF|gemma-4-26B-A4B-it-UD-Q4_K_M.gguf|gemma-4-26b-a4b-it|16384|16950"
  else echo "unsloth/gemma-4-26B-A4B-it-GGUF|gemma-4-26B-A4B-it-UD-Q5_K_M.gguf|gemma-4-26b-a4b-it|32768|21150"
  fi
}
LIGNE="$(choisir "$VRAM")" || die "VRAM of $VRAM MiB: too little for a useful model (3.8 GiB at least)"
IFS='|' read -r DEPOT GGUF ALIAS CTX TAILLE <<EOF
$LIGNE
EOF
dire "VRAM $VRAM MiB -> $ALIAS ($GGUF), context $CTX"

# --- 2. Modèle GGUF (reprise d'un téléchargement interrompu : fichier .part)
FICHIER="$DIR/$GGUF"
if [ ! -s "$FICHIER" ]; then
  LIBRE="$(df -Pm "$DIR" 2>/dev/null | awk 'NR==2 {print $4}' || true)"
  case "$LIBRE" in ''|*[!0-9]*) ;; *) [ "$LIBRE" -gt $((TAILLE + 1500)) ] || die "disk: $LIBRE MiB free, $((TAILLE + 1500)) needed" ;; esac
  dire "downloading $GGUF (~$TAILLE MB)"
  curl -fL --retry 5 -C - -o "$FICHIER.part" "https://huggingface.co/$DEPOT/resolve/main/$GGUF"
  mv "$FICHIER.part" "$FICHIER"
fi

# --- 3. llama-server : celui du PATH, sinon le binaire précompilé CUDA de la dernière version, sinon une compilation
avec_cuda() { "$1" --list-devices 2>&1 | grep -qi cuda; }
libs() { LD_LIBRARY_PATH="$(find "$DIR/llama" -name '*.so*' -printf '%h\n' 2>/dev/null | sort -u | tr '\n' ':')${LD_LIBRARY_PATH:-}"; export LD_LIBRARY_PATH; }
LLAMA="$(command -v llama-server || find "$DIR/llama" "$DIR/src/build/bin" -name llama-server -type f 2>/dev/null | head -1 || true)"
if [ -z "$LLAMA" ]; then
  CU="$(nvidia-smi 2>/dev/null | sed -n 's/.*CUDA Version: *\([0-9]*\)\..*/\1/p' | head -1 || true)"
  if [ "${CU:-12}" -ge 13 ]; then V=13.5; else V=12.8; fi
  URL="$(curl -fsSL "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=8" | grep -o "https://[^\"]*/llama-b[0-9]*-bin-ubuntu-cuda-$V-x64\.tar\.gz" | head -1 || true)"
  if [ -n "$URL" ]; then
    dire "llama.cpp: prebuilt CUDA binary $V"
    mkdir -p "$DIR/llama"; curl -fL --retry 3 "$URL" | tar xz -C "$DIR/llama"
    LLAMA="$(find "$DIR/llama" -name llama-server -type f | head -1)"; libs
    if ! avec_cuda "$LLAMA"; then # bibliothèques CUDA absentes du système : paquet cudart de la même version
      dire "CUDA libraries missing: cudart package"
      curl -fL --retry 3 "${URL/\/llama-b/\/cudart-llama-b}" | tar xz -C "$DIR/llama"; libs
    fi
  fi
  if [ -z "$LLAMA" ] || ! avec_cuda "$LLAMA"; then
    command -v nvcc >/dev/null && command -v cmake >/dev/null && command -v git >/dev/null || die "no usable llama.cpp with CUDA (prebuilt binary refused, and no nvcc, cmake and git to build)"
    dire "building llama.cpp with CUDA: several minutes"
    [ -d "$DIR/src" ] || git clone --depth 1 https://github.com/ggml-org/llama.cpp "$DIR/src"
    cmake -S "$DIR/src" -B "$DIR/src/build" -DGGML_CUDA=ON -DLLAMA_CURL=OFF -DCMAKE_BUILD_TYPE=Release >/dev/null
    cmake --build "$DIR/src/build" --target llama-server -j "$(nproc)" >/dev/null
    LLAMA="$DIR/src/build/bin/llama-server"
  fi
fi
avec_cuda "$LLAMA" || die "$LLAMA sees no CUDA GPU: the server would run on the CPU"

# --- 4. Serveur local : la clé est obligatoire (sans elle, n'importe qui utilise le GPU)
CLE="$(openssl rand -hex 24 2>/dev/null || head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
[ "${#CLE}" -ge 32 ] || die "key not generated"
nohup "$LLAMA" -m "$FICHIER" --alias "$ALIAS" --host 127.0.0.1 --port "$PORT" --api-key "$CLE" -c "$CTX" -np 1 -ngl 99 --reasoning off --no-webui >"$DIR/llama.log" 2>&1 </dev/null &
SPID=$!; PIDS="$PIDS $SPID"
dire "loading the model (a few minutes for big ones)"
PRET=0
for _ in $(seq 1 1200); do
  if curl -fs "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then PRET=1; break; fi
  kill -0 "$SPID" 2>/dev/null || break
  sleep 0.5
done
if [ "$PRET" != 1 ]; then sed "s/$CLE/***/g" "$DIR/llama.log" | tail -n 20 >&2; die "llama-server does not answer"; fi
CODE="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/v1/models" || true)"
[ "$CODE" = 401 ] || die "the server answers HTTP $CODE without a key (401 expected): tunnel not open"

# --- 5. Tunnel sans compte
TUNNEL="$(command -v cloudflared || true)"
if [ -z "$TUNNEL" ]; then
  case "$(uname -m)" in x86_64|amd64) ARCH=amd64 ;; aarch64|arm64) ARCH=arm64 ;; *) die "architecture $(uname -m): install cloudflared by hand" ;; esac
  dire "downloading cloudflared ($ARCH)"
  curl -fL --retry 3 -o "$DIR/cloudflared" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$ARCH"
  chmod +x "$DIR/cloudflared"; TUNNEL="$DIR/cloudflared"
fi
nohup "$TUNNEL" tunnel --no-autoupdate --url "http://127.0.0.1:$PORT" >"$DIR/tunnel.log" 2>&1 </dev/null &
TPID=$!; PIDS="$PIDS $TPID"
ADRESSE=""
for _ in $(seq 1 120); do
  ADRESSE="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$DIR/tunnel.log" 2>/dev/null | head -1 || true)"
  [ -n "$ADRESSE" ] && break
  kill -0 "$TPID" 2>/dev/null || break
  sleep 0.5
done
if [ -z "$ADRESSE" ]; then tail -n 20 "$DIR/tunnel.log" >&2; die "no tunnel address"; fi

# --- 6. La commande à copier sur la machine de nissya
OK=1
echo
echo "=== Host ready: $ALIAS, context $CTX ==="
echo "Paste this command on the nissya machine (the key appears only here):"
echo
echo "node nissya.mjs host add $NOM $ADRESSE/v1 --key $CLE --model $ALIAS --context $CTX"
echo
echo "The host lives as long as this notebook: the tunnel address changes at every launch. Stop: kill$PIDS"
