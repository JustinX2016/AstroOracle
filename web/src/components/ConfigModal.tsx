import { useState } from "react";
import type { NetworkConfig } from "../types/oracle";

interface ConfigModalProps {
  network: NetworkConfig;
  onSave: (updated: NetworkConfig) => void;
  onReset: () => void;
  onClose: () => void;
}

export function ConfigModal({ network, onSave, onReset, onClose }: ConfigModalProps) {
  const [form, setForm] = useState<NetworkConfig>({ ...network });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="card-header">
          <div className="card-title">Network &amp; Realm Endpoints ({network.label})</div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="field">
          <label>Chain ID</label>
          <input
            className="input mono"
            value={form.chainId}
            onChange={(e) => setForm({ ...form, chainId: e.target.value.trim() })}
          />
        </div>

        <div className="field">
          <label>Gno JSON-RPC URL</label>
          <input
            className="input mono"
            value={form.rpcUrl}
            onChange={(e) => setForm({ ...form, rpcUrl: e.target.value.trim() })}
          />
        </div>

        <div className="field">
          <label>Oracle Realm Path (deployed on {form.chainId})</label>
          <input
            className="input mono"
            value={form.oracleRealm}
            onChange={(e) => setForm({ ...form, oracleRealm: e.target.value.trim() })}
          />
        </div>

        <div className="field">
          <label>AstroOracle v3 Realm Path (Merkle Batch)</label>
          <input
            className="input mono"
            value={form.oracleV3Realm || ""}
            onChange={(e) => setForm({ ...form, oracleV3Realm: e.target.value.trim() })}
            placeholder="gno.land/r/.../astrooracle/oracle_v3"
          />
        </div>

        <div className="field">
          <label>v3 Committee Realm Path</label>
          <input
            className="input mono"
            value={form.committeeRealm || ""}
            onChange={(e) => setForm({ ...form, committeeRealm: e.target.value.trim() })}
            placeholder="gno.land/r/.../astrooracle/committee"
          />
        </div>

        <div className="field">
          <label>v3 Fee Escrow Realm Path</label>
          <input
            className="input mono"
            value={form.feeEscrowRealm || ""}
            onChange={(e) => setForm({ ...form, feeEscrowRealm: e.target.value.trim() })}
            placeholder="gno.land/r/.../astrooracle/fee_escrow"
          />
        </div>

        <div className="field">
          <label>Demo Vault Realm Path</label>
          <input
            className="input mono"
            value={form.vaultRealm}
            onChange={(e) => setForm({ ...form, vaultRealm: e.target.value.trim() })}
          />
        </div>

        <div className="field">
          <label>Off-chain Aggregator Pull-API URL</label>
          <input
            className="input mono"
            value={form.aggregatorUrl}
            onChange={(e) => setForm({ ...form, aggregatorUrl: e.target.value.trim() })}
          />
        </div>

        <div className="field">
          <label>Astro Bolt Realm Path (2-Phase Perp Settlement)</label>
          <input
            className="input mono"
            value={form.boltRealm || ""}
            onChange={(e) => setForm({ ...form, boltRealm: e.target.value.trim() })}
            placeholder="gno.land/r/.../astrooracle/bolt_v2"
          />
        </div>

        <div className="field">
          <label>Astro Bolt Stream Gateway URL (/api/bolt or ws://)</label>
          <input
            className="input mono"
            value={form.boltUrl || ""}
            onChange={(e) => setForm({ ...form, boltUrl: e.target.value.trim() })}
            placeholder="/api/bolt"
          />
        </div>

        <div className="field">
          <label>Astro PoR Realm Path (Reserve Circuit Breaker)</label>
          <input
            className="input mono"
            value={form.porRealm || ""}
            onChange={(e) => setForm({ ...form, porRealm: e.target.value.trim() })}
            placeholder="gno.land/r/.../astrooracle/por"
          />
        </div>

        <div className="field">
          <label>Signer Registry Realm Path (Validator Onboarding)</label>
          <input
            className="input mono"
            value={form.registryRealm || ""}
            onChange={(e) => setForm({ ...form, registryRealm: e.target.value.trim() })}
            placeholder="gno.land/r/.../astrooracle/registry_v2"
          />
        </div>

        <div className="row-gap" style={{ justifyContent: "space-between", marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              onReset();
              onClose();
            }}
          >
            Reset Defaults
          </button>
          <div className="row-gap">
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                onSave(form);
                onClose();
              }}
            >
              Save &amp; Refresh
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
