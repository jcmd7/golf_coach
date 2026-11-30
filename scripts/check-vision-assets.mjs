import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const manifest = JSON.parse(
  await readFile("scripts/vision-assets.json", "utf8"),
);
for (const [name, hash] of Object.entries(manifest)) {
  const bytes = await readFile("public/vision/v1/" + name);
  if (createHash("sha256").update(bytes).digest("hex") !== hash)
    throw new Error("Vision asset mismatch: " + name);
}
console.log("Versioned same-origin vision assets verified.");
