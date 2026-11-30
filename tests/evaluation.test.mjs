import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
test("recorded evaluation identifies exact public inputs, model, source version and reference limits", async () => {
  const cases = JSON.parse(
    await readFile("docs/evaluation/cases.json", "utf8"),
  );
  const result = JSON.parse(
    await readFile("docs/evaluation/results.json", "utf8"),
  );
  assert.equal(cases.expertReviewed, false);
  assert.equal(cases.blinded, false);
  assert.equal(
    new Set(
      cases.cases
        .filter((c) => c.id !== "no-person")
        .map((c) => c.sourceRecording),
    ).size,
    2,
  );
  for (const fixture of cases.cases) {
    assert.equal(sha(await readFile(fixture.file)), fixture.sha256);
    const measured = result.results.find((r) => r.id === fixture.id);
    assert.ok(measured);
    assert.equal(measured.sha256, fixture.sha256);
    assert.equal(measured.runs.length, result.repeats);
    assert.ok(
      measured.runs.every(
        (r) => Number.isFinite(r.elapsedMs) && r.elapsedMs > 0,
      ),
    );
    assert.deepEqual(
      measured.topReferenceInterval,
      fixture.topReferenceInterval,
    );
  }
  for (const [file, hash] of Object.entries(result.codeHashes))
    assert.equal(
      sha(await readFile(file)),
      hash,
      "Rerun evaluation after changing measured domain code.",
    );
  assert.equal(
    result.modelSha256,
    "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1",
  );
});

test("production GPU and CPU reports cover both phase references and negative controls", async () => {
  for (const name of ["results.json", "results-cpu.json"]) {
    const report = JSON.parse(
      await readFile("docs/evaluation/" + name, "utf8"),
    );
    assert.deepEqual(report.failures, []);
    for (const [path, hash] of Object.entries(report.codeHashes))
      assert.equal(sha(await readFile(path)), hash);
    for (const item of report.results)
      for (const run of item.runs) {
        assert.equal(run.delegate, report.mode);
        assert.equal(run.capturePass, item.expectedCapture);
        if (item.topReferenceInterval)
          assert.equal(run.referenceDistanceSeconds, 0);
        if (item.impactReferenceInterval)
          assert.equal(run.impactReferenceDistanceSeconds, 0);
      }
  }
});
