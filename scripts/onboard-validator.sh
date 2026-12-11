#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OFFCHAIN_DIR="$REPO_ROOT/offchain"
SECRETS_DIR="$OFFCHAIN_DIR/deploy/secrets"
SEED_FILE="$SECRETS_DIR/signer.seed"
OUT_ENV="$OFFCHAIN_DIR/deploy/.env.validator"

CHAIN_ID="onyx-1"
REALM="gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2"
REGISTRY_REALM="gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry"
AGGREGATORS="https://www.astroteam.site/api/pull,https://pull.astroteam.site"
BOLT_URLS="https://bolt.astroteam.site"
REGION="ap-southeast"
LABEL="validator-$(hostname -s 2>/dev/null || echo node)"
PORT="8081"
SUBMIT_TOKEN=""

# Supports both Phase H named flags and legacy positional args: <aggregator_url> <label>
if [[ $# -gt 0 && "${1:-}" != --* ]]; then
  AGGREGATORS="${1:-$AGGREGATORS}"
  if [[ $# -ge 2 && "${2:-}" != --* ]]; then
    LABEL="$2"
    shift 2
  else
    shift 1
  fi
fi

while [[ $# -gt 0 ]]; do
  case "$1" in
    --chain-id) CHAIN_ID="$2"; shift 2 ;;
    --oracle) REALM="$2"; shift 2 ;;
    --moniker) LABEL="$2"; shift 2 ;;
    --region) REGION="$2"; shift 2 ;;
    --aggregators) AGGREGATORS="$2"; shift 2 ;;
    --bolt-urls) BOLT_URLS="$2"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --submit-token) SUBMIT_TOKEN="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done

if ! command -v go >/dev/null 2>&1; then
  echo "Error: Go 1.25+ is required to generate an Ed25519 validator keypair." >&2
  exit 1
fi

echo "==> Generating fresh Ed25519 validator keypair via astro-signer -keygen..."
KEYGEN_OUT="$(cd "$OFFCHAIN_DIR" && go run ./cmd/astro-signer -keygen)"
SEED_HEX="$(printf '%s\n' "$KEYGEN_OUT" | sed -n 's/^SEED_HEX=//p')"
PUBKEY_HEX="$(printf '%s\n' "$KEYGEN_OUT" | sed -n 's/^PUBKEY_HEX=//p')"

if [[ -z "$SEED_HEX" || -z "$PUBKEY_HEX" ]]; then
  echo "Error: failed to parse keygen output" >&2
  exit 1
fi

mkdir -p "$SECRETS_DIR"
chmod 700 "$SECRETS_DIR"
printf '%s\n' "$SEED_HEX" > "$SEED_FILE"
chmod 600 "$SEED_FILE"

cat > "$OUT_ENV" <<EOF
# Independent AstroOracle Phase H Validator Config (seed stored separately in ./secrets/signer.seed)
ASTRO_CHAIN_ID=$CHAIN_ID
ASTRO_REALM_PATH=$REALM
ASTRO_FEEDS=GNOT/USD,BTC/USD,ETH/USD,USDC/USD,ATOM/USD
ASTRO_WS_STREAM=true
ASTRO_POLL_INTERVAL=2s
ASTRO_SIGNER_PORT=$PORT
ASTRO_SIGNER_SEED_FILE=/run/secrets/signer.seed
ASTRO_AGGREGATOR_URLS=$AGGREGATORS
ASTRO_BOLT_URLS=$BOLT_URLS
ASTRO_SUBMIT_TOKEN=$SUBMIT_TOKEN
ASTRO_REGION=$REGION
ASTRO_MONIKER=$LABEL
EOF
chmod 600 "$OUT_ENV"

echo ""
echo "Isolated secret seed written (0600): $SEED_FILE"
echo "Validator environment written (0600): $OUT_ENV"
echo "========================================================================"
echo "SHARE ONLY YOUR PUBLIC KEY (NEVER secrets/signer.seed):"
echo "  Moniker    : $LABEL"
echo "  Region     : $REGION"
echo "  PUBKEY_HEX : $PUBKEY_HEX"
echo ""
echo "1) Applicant command (onboard via registry / Become a Signer):"
echo "   gnokey maketx call -pkgpath \"$REGISTRY_REALM\" -func \"ApplyAsSigner\" -args \"$PUBKEY_HEX\" -args \"$LABEL\" -args \"Independent Operator\" -args \"$REGION\" -args \"github.com/handle\" -args \"4 vCPU · 8 GB RAM · Docker hardened Ed25519\" -gas-fee 150000ugnot -gas-wanted 15000000 -max-deposit 3000000ugnot -chainid \"$CHAIN_ID\" -remote https://rpc.onyx.testnets.gno.land:443 <your_key>"
echo ""
echo "2) Admin governance whitelist command (oracle_v2):"
echo "   gnokey maketx call -pkgpath \"$REALM\" -func \"AddSigner\" -args \"$PUBKEY_HEX\" -args \"$LABEL\" -gas-fee 150000ugnot -gas-wanted 10000000 -max-deposit 5000000ugnot -chainid \"$CHAIN_ID\" -remote https://rpc.onyx.testnets.gno.land:443 <admin_key>"
echo ""
echo "3) Start hardened Docker validator node:"
echo "   cd $OFFCHAIN_DIR/deploy && docker compose -f docker-compose.validator.yml up -d --build"
echo "========================================================================"
