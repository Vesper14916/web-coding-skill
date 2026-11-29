import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Layering: data/ → core/ (contract, pure) → server/ (DAL) → ui/ → app/.
// ui/ may import only core/; core/ imports nothing from the app; only app/ and server/
// touch server/dal. Dynamic import() is banned in core/ and ui/ so it cannot bypass this.
const restrictedImports = (patterns) => ({
  "no-restricted-imports": ["error", { patterns }],
  "no-restricted-syntax": [
    "error",
    { selector: "ImportExpression", message: "No dynamic import() in this layer (layering rule)." },
  ],
});

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["core/**/*.{ts,tsx}"],
    rules: restrictedImports([
      { group: ["@/server/*", "@/ui/*", "@/app/*", "next", "next/*", "react", "react-dom", "node:*"], message: "core/ is pure: no framework, Node or app imports." },
    ]),
  },
  {
    files: ["ui/**/*.{ts,tsx}"],
    rules: restrictedImports([
      { group: ["@/server/*", "@/app/*", "@/data/*", "node:*"], message: "ui/ may import only core/." },
      // Relative paths too, so ../../server/... cannot bypass the alias rule.
      { regex: "(^|/)\\.\\./(.*/)?(server|app|data)(/|$)", message: "ui/ may import only core/." },
    ]),
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", ".agents/**", "playwright-report/**", "test-results/**"]),
]);
