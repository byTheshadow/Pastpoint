import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, relative, join } from "node:path";

function pastpointWorker(): Plugin {
  let root = "";
  let output = "";
  return {
    name: "pastpoint-worker",
    apply: "build",
    configResolved(config) {
      root = config.root;
      output = resolve(root, config.build.outDir);
    },
    writeBundle(_options, bundle) {
      const publicDir = join(root, "public");
      const publicFiles: string[] = [];
      function visit(dir: string) {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const path = join(dir, entry.name);
          if (entry.isDirectory()) visit(path);
          else if (entry.isFile()) publicFiles.push(relative(publicDir, path).replace(/\\/g, "/"));
        }
      }
      visit(publicDir);
      const files = [...new Set(["index.html", ...Object.keys(bundle), ...publicFiles])]
        .filter(path => path !== "sw.js" && !path.endsWith(".map")).sort();
      const hash = createHash("sha256");
      const template = readFileSync(join(publicDir, "sw.js"), "utf8");
      hash.update(template);
      for (const path of files) {
        hash.update(path);
        const item = bundle[path];
        if (item) hash.update(item.type === "chunk" ? item.code : item.source);
        else hash.update(readFileSync(join(path === "index.html" ? output : publicDir, path)));
      }
      const worker = template.replace("__PASTPOINT_BUILD__", hash.digest("hex").slice(0, 16))
        .replace("__PASTPOINT_ASSETS__", JSON.stringify(files));
      writeFileSync(join(output, "sw.js"), worker);
    },
  };
}

export default defineConfig({
  base: "/Pastpoint/",
  plugins: [react(), pastpointWorker()],
  resolve: {
    alias: {
      "@kernel": fileURLToPath(new URL("./src/kernel", import.meta.url)),
      "@apps": fileURLToPath(new URL("./src/apps", import.meta.url)),
    },
  },
});
