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
