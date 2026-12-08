#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OFFCHAIN_DIR="$REPO_ROOT/offchain"
OUT_ENV="$OFFCHAIN_DIR/deploy/.env.validator"

AGGREGATOR_URL="${1:-https://oracle-api.yourdomain.com}"
LABEL="${2:-validator-$(hostname -s 2>/dev/null || echo node)}"
REALM="gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle"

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

cat > "$OUT_ENV" <<EOF
# Independent AstroOracle Validator Config (NEVER commit or share ASTRO_SIGNER_SEED)
ASTRO_CHAIN_ID=onyx-1
ASTRO_REALM_PATH=$REALM
ASTRO_FEEDS=GNOT/USD,BTC/USD,ETH/USD,USDC/USD,ATOM/USD
ASTRO_WS_STREAM=true
ASTRO_POLL_INTERVAL=2s
ASTRO_AGGREGATOR_URL=$AGGREGATOR_URL
ASTRO_SIGNER_SEED=$SEED_HEX
EOF
chmod 600 "$OUT_ENV"

echo ""
echo "Validator environment written cleanly (0600): $OUT_ENV"
echo "========================================================================"
echo "SHARE ONLY YOUR PUBLIC KEY WITH ASTROORACLE ADMIN:"
echo "  Label      : $LABEL"
echo "  PUBKEY_HEX : $PUBKEY_HEX"
echo ""
echo "Admin governance command:"
echo "  gnokey maketx call -pkgpath \"$REALM\" -func \"AddSigner\" -args \"$PUBKEY_HEX\" -args \"$LABEL\" -gas-fee 150000ugnot -gas-wanted 10000000 -max-deposit 5000000ugnot -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <admin_key>"
echo ""
echo "Next step — start your signer node:"
echo "  cd $OFFCHAIN_DIR/deploy && docker compose -f docker-compose.validator.yml up -d --build"
echo "========================================================================"
