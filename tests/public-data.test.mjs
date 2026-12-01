import { describe, it } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { validatePublicJson } from "../scripts/validate-public-json.mjs";

const publicDir = path.resolve("public");
const requiredFiles = [
  path.join(publicDir, "data", "repositories.json"),
  path.join(publicDir, "data", "organizations.json"),
  path.join(publicDir, "data", "repositories_stats.json"),
  path.join(publicDir, "treemap", "entries.json"),
];

describe("public/ compile-time JSON schemas", () => {
  it("matches types/public-data.d.ts when data is present", (t) => {
    if (requiredFiles.some((f) => !fs.existsSync(f))) {
      t.skip("public/ data not pulled yet (validated during build)");
      return;
    }
    validatePublicJson(publicDir);
  });
});
