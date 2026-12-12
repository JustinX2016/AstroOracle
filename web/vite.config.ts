import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api/aggregator": {
        target: "http://127.0.0.1:8080",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/aggregator/, ""),
      },
      "/api/mainnet-rpc": {
        target: "https://rpc.gno.land:443",
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/api\/mainnet-rpc/, ""),
      },
      "/api/onyx-rpc": {
        target: "https://rpc.onyx.testnets.gno.land:443",
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/api\/onyx-rpc/, ""),
      },
      "/api/local-rpc": {
        target: "http://127.0.0.1:26657",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/local-rpc/, ""),
      },
    },
  },
});
