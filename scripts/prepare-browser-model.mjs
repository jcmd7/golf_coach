import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const modelPath = process.env.FAIRWAY_MODEL_PATH || ".cache/fairway-e2e/pose_landmarker_full.task";
export const modelHash = "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1";
const url = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";
export const verified = bytes => createHash("sha256").update(bytes).digest("hex") === modelHash;

let existing;
try { existing = await readFile(modelPath); } catch (error) { if (error.code !== "ENOENT") throw error; }
if (existing && !verified(existing)) throw new Error("Browser-test model checksum mismatch; remove or replace the cached file deliberately.");
if (!existing) {
  if (process.env.FAIRWAY_MODEL_PATH) throw new Error("FAIRWAY_MODEL_PATH does not exist.");
  const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!verified(bytes)) throw new Error("Downloaded browser-test model checksum mismatch.");
  await mkdir(dirname(modelPath), { recursive: true });
  await writeFile(modelPath, bytes);
}
console.log("Browser-test pose model verified (SHA-256).");
