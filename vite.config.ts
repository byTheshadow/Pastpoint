import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  base: "/Pastpoint/",
  plugins: [react()],
  resolve: {
    alias: {
      "@kernel": fileURLToPath(new URL("./src/kernel", import.meta.url)),
      "@apps": fileURLToPath(new URL("./src/apps", import.meta.url)),
    },
  },
});
