const MAX_ENTRIES_PER_NS = 256;
const namespaces = new Map();

function getNamespaceMap(namespace) {
  let store = namespaces.get(namespace);
  if (!store) {
    store = new Map();
    namespaces.set(namespace, store);
  }
  return store;
}

export function getCache({ namespace = "default" } = {}) {
  const ns = String(namespace || "default");
  const store = getNamespaceMap(ns);

  return {
    async get(key) {
      const k = String(key);
      const entry = store.get(k);
      if (!entry) return null;
      if (entry.expiresAtMs > 0 && Date.now() >= entry.expiresAtMs) {
        store.delete(k);
        return null;
      }
      return entry.value;
    },

    async set(key, value, opts = {}) {
      const k = String(key);
      const ttlSec =
        typeof opts.ttl === "number" && Number.isFinite(opts.ttl) && opts.ttl > 0
          ? opts.ttl
          : 60;
      const now = Date.now();

      if (store.size >= MAX_ENTRIES_PER_NS && !store.has(k)) {
        for (const [ek, ev] of store) {
          if (ev.expiresAtMs > 0 && now >= ev.expiresAtMs) {
            store.delete(ek);
          }
        }
        if (store.size >= MAX_ENTRIES_PER_NS) {
          const oldest = store.keys().next().value;
          if (oldest !== undefined) store.delete(oldest);
        }
      }

      store.set(k, {
        value,
        expiresAtMs: now + ttlSec * 1000,
      });
    },

    async delete(key) {
      store.delete(String(key));
    },
  };
}

export function metric() {
  // No-op outside Vercel Functions runtime.
}
