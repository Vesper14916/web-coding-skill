import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// G-P0-13: the layer rule must reject a ui/ file that imports the data access layer.
describe("layering lint rule", () => {
  const eslint = new ESLint({ cwd: process.cwd() });

  it("rejects ui/ importing server/", async () => {
    const [res] = await eslint.lintText(
      'import { getSiteContent } from "@/server/dal/content";\nexport const x = getSiteContent;\n',
      { filePath: "ui/sample.tsx" },
    );
    expect(res.messages.some((m) => m.ruleId === "no-restricted-imports")).toBe(true);
  });

  it("rejects ui/ importing server/ by a relative path", async () => {
    const [res] = await eslint.lintText(
      'import { getSiteContent } from "../../server/dal/content";\nexport const x = getSiteContent;\n',
      { filePath: "ui/rift/sample.tsx" },
    );
    expect(res.messages.some((m) => m.ruleId === "no-restricted-imports")).toBe(true);
  });

  it("rejects dynamic import() in core/", async () => {
    const [res] = await eslint.lintText('export const load = () => import("./x");\n', {
      filePath: "core/sample.ts",
    });
    expect(res.messages.some((m) => m.ruleId === "no-restricted-syntax")).toBe(true);
  });

  it("allows ui/ importing core/", async () => {
    const [res] = await eslint.lintText(
      'import { CONTRACT_VERSION } from "@/core/contract/schema";\nexport const v = CONTRACT_VERSION;\n',
      { filePath: "ui/ok.tsx" },
    );
    expect(res.messages.filter((m) => m.ruleId === "no-restricted-imports")).toHaveLength(0);
  });
});
