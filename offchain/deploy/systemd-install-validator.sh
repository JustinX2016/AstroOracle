#!/usr/bin/env bash
set -euo pipefail

# Hardened Linux systemd installer for an independent AstroOracle validator node (Phase H).
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OFFCHAIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

CHAIN_ID="onyx-1"
ORACLE_REALM="gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2"
REGISTRY_REALM="gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry"
MONIKER="validator-$(hostname -s 2>/dev/null || echo node)"
REGION="ap-southeast"
AGGREGATORS="https://www.astroteam.site/api/pull,https://pull.astroteam.site"
BOLT_URLS="https://bolt.astroteam.site"
SUBMIT_TOKEN=""
LISTEN_ADDR="127.0.0.1:8081"
ENCRYPT_TPM="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --chain-id) CHAIN_ID="$2"; shift 2 ;;
    --oracle) ORACLE_REALM="$2"; shift 2 ;;
    --moniker) MONIKER="$2"; shift 2 ;;
    --region) REGION="$2"; shift 2 ;;
    --aggregators) AGGREGATORS="$2"; shift 2 ;;
    --bolt-urls) BOLT_URLS="$2"; shift 2 ;;
    --submit-token) SUBMIT_TOKEN="$2"; shift 2 ;;
    --listen) LISTEN_ADDR="$2"; shift 2 ;;
    --encrypt-tpm) ENCRYPT_TPM="true"; shift 1 ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (or with sudo) to install /etc/astrooracle and systemd unit." >&2
  exit 1
fi

if command -v go >/dev/null 2>&1; then
  echo "==> Building hardened astro-signer binary..."
  (cd "$OFFCHAIN_DIR" && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /usr/local/bin/astro-signer ./cmd/astro-signer)
elif [[ ! -x /usr/local/bin/astro-signer ]]; then
  echo "Error: Go is not installed and /usr/local/bin/astro-signer not found." >&2
  exit 1
fi
chmod 0755 /usr/local/bin/astro-signer

install -d -m 0700 /etc/astrooracle

SEED_PATH="/etc/astrooracle/signer.seed"
PUBKEY_HEX=""
if [[ ! -f "$SEED_PATH" ]]; then
  echo "==> Generating fresh Ed25519 keypair into $SEED_PATH (chmod 0400)..."
  KEYGEN_OUT="$(/usr/local/bin/astro-signer -keygen)"
  SEED_HEX="$(printf '%s\n' "$KEYGEN_OUT" | sed -n 's/^SEED_HEX=//p')"
  PUBKEY_HEX="$(printf '%s\n' "$KEYGEN_OUT" | sed -n 's/^PUBKEY_HEX=//p')"
  if [[ -z "$SEED_HEX" || -z "$PUBKEY_HEX" ]]; then
    echo "Error: failed to parse keygen output" >&2
    exit 1
  fi
  printf '%s\n' "$SEED_HEX" > "$SEED_PATH"
  chown root:root "$SEED_PATH"
  chmod 0400 "$SEED_PATH"
else
  echo "==> Reusing existing seed at $SEED_PATH"
  PUBKEY_HEX="(derived from existing $SEED_PATH — check /health after start)"
fi

ENV_PATH="/etc/astrooracle/validator.env"
cat > "$ENV_PATH" <<EOF
ASTRO_CHAIN_ID=$CHAIN_ID
ASTRO_REALM_PATH=$ORACLE_REALM
ASTRO_FEEDS=GNOT/USD,BTC/USD,ETH/USD,USDC/USD,ATOM/USD
ASTRO_WS_STREAM=true
ASTRO_POLL_INTERVAL=2s
ASTRO_SIGNER_LISTEN=$LISTEN_ADDR
ASTRO_REGION=$REGION
ASTRO_MONIKER=$MONIKER
ASTRO_AGGREGATOR_URLS=$AGGREGATORS
ASTRO_BOLT_URLS=$BOLT_URLS
ASTRO_SUBMIT_TOKEN=$SUBMIT_TOKEN
EOF
chown root:root "$ENV_PATH"
chmod 0600 "$ENV_PATH"

UNIT_DST="/etc/systemd/system/astro-signer.service"
cp "$SCRIPT_DIR/astro-signer.service" "$UNIT_DST"

if [[ "$ENCRYPT_TPM" == "true" ]]; then
  if command -v systemd-creds >/dev/null 2>&1; then
    echo "==> Sealing signer.seed with systemd-creds TPM2..."
    if systemd-creds encrypt "$SEED_PATH" /etc/astrooracle/signer.seed.cred; then
      chmod 0400 /etc/astrooracle/signer.seed.cred
      sed -i 's|^LoadCredential=signer.seed:/etc/astrooracle/signer.seed$|LoadCredentialEncrypted=signer.seed:/etc/astrooracle/signer.seed.cred|' "$UNIT_DST"
      echo "    TPM2 encrypted credential written to /etc/astrooracle/signer.seed.cred"
    else
      echo "WARN: systemd-creds TPM2 sealing failed; keeping standard LoadCredential." >&2
    fi
  else
    echo "WARN: systemd-creds unavailable; keeping standard LoadCredential." >&2
  fi
fi

systemctl daemon-reload
systemctl enable astro-signer.service
systemctl restart astro-signer.service

if command -v curl >/dev/null 2>&1 && [[ "$LISTEN_ADDR" == 127.0.0.1:* ]]; then
  sleep 2
  HEALTH_JSON="$(curl -sS "http://$LISTEN_ADDR/health" || true)"
  EXTRACTED_PUB="$(printf '%s' "$HEALTH_JSON" | sed -n 's/.*"pub_key_hex":"\([0-9a-f]\{64\}\)".*/\1/p')"
  if [[ -n "$EXTRACTED_PUB" ]]; then
    PUBKEY_HEX="$EXTRACTED_PUB"
  fi
fi

echo ""
echo "========================================================================"
echo "AstroOracle systemd Validator Installed & Running (astro-signer.service)"
echo "  Moniker    : $MONIKER"
echo "  Region     : $REGION"
echo "  PUBKEY_HEX : $PUBKEY_HEX"
echo ""
echo "Check health:"
echo "  systemctl status astro-signer --no-pager"
echo "  curl -s http://$LISTEN_ADDR/health"
echo ""
echo "Apply on-chain via registry:"
echo "  gnokey maketx call -pkgpath \"$REGISTRY_REALM\" -func \"ApplyAsSigner\" -args \"$PUBKEY_HEX\" -args \"$MONIKER\" -args \"Independent Operator\" -args \"$REGION\" -args \"github.com/handle\" -args \"Linux systemd HSM/LoadCredential\" -gas-fee 150000ugnot -gas-wanted 15000000 -max-deposit 3000000ugnot -chainid \"$CHAIN_ID\" -remote https://rpc.onyx.testnets.gno.land:443 <your_key>"
echo "========================================================================"
