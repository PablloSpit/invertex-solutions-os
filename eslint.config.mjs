import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
export default defineConfig([...nextVitals, ...nextTs, globalIgnores([".next/**","node_modules/**","public/sw.js","public/cidade-3d/**"]),
  // Electron: main e preload rodam em CommonJS, que carrega módulos com require.
  { files: ["desktop/main.js", "desktop/preload.js"], rules: { "@typescript-eslint/no-require-imports": "off" } }]);
