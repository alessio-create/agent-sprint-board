import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// La porta 8080 non è arbitraria: deve stare nella lista dei Redirect URL del
// progetto Supabase del cliente, altrimenti l'accesso in locale non torna
// indietro. Se la cambi qui, cambiala anche là.
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
}));
