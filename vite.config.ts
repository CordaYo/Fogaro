import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [reactRouter()],
  server: { port: 5173, host: "localhost" },
  // Traen archivos nativos o WebAssembly: Node los carga directamente.
  ssr: { external: ["@electric-sql/pglite", "sharp", "postgres"] },
});
