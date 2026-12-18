import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Même origine qu'en ligne : /api est relayé vers l'API locale (wrangler dev).
    proxy: { "/api": { target: "http://localhost:8787", changeOrigin: false } },
  },
});
