import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { buildReleaseId, stampBuildRelease } from "../scripts/stamp-build-release.mjs";

const shaA = "a".repeat(40);
const shaB = "b".repeat(40);
const baseRelease = "2026.09.08.29";
assert.notEqual(buildReleaseId(baseRelease, shaA), buildReleaseId(baseRelease, shaB));
assert.throws(() => buildReleaseId(baseRelease, "invalid"), /GITHUB_SHA/);

const root = mkdtempSync(join(tmpdir(), "iqbasket-release-"));
try {
  mkdirSync(join(root, "dist"));
  writeFileSync(join(root, "release.json"), JSON.stringify({ release: baseRelease, label: "existing" }));
  const sourceHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  writeFileSync(join(root, "dist", "index.html"), sourceHtml);
  const actual = stampBuildRelease({ root, commitSha: shaA });
  const published = JSON.parse(readFileSync(join(root, "dist", "release.json"), "utf8"));
  const html = readFileSync(join(root, "dist", "index.html"), "utf8");

  assert.equal(actual, `${baseRelease}-${shaA.slice(0, 12)}`);
  assert.equal(published.release, actual, "El guard debe comparar exactamente la versión del HTML.");
  assert.equal(published.commit, shaA);
  assert.equal(published.source_release, baseRelease);
  assert.equal(published.label, "existing");
  assert.ok(html.includes(actual));
  assert.ok(!html.includes("__IQBASKET_RELEASE_VALUE__"));
  assert.match(html, /window\.__IQBASKET_BUILD_RELEASE__ = buildRelease/);
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(([, attrs]) => !/\bsrc\s*=|\btype\s*=/i.test(attrs))
    .map(([, , code]) => code);
  const window = {};
  const checks = [];
  const sandbox = { window, document: { addEventListener() {} }, addEventListener() {},
    setInterval(fn) { checks.push(fn); }, fetch: async () => ({ ok: true, json: async () => ({ release: actual }) }) };
  for (const script of inline) runInNewContext(script, sandbox);
  assert.equal(window.__IQBASKET_BUILD_RELEASE__, actual, "El identificador JavaScript debe conservarse.");
  await checks[0]();
  assert.equal(window.__IQBASKET_PUBLISHED_RELEASE__, actual);
  assert.equal(window.__IQBASKET_RELEASE_STALE__, undefined);
  assert.throws(() => buildReleaseId("bad' release", shaA), /GITHUB_SHA/);
  assert.equal(JSON.parse(readFileSync(join(root, "release.json"), "utf8")).release, baseRelease);
  assert.throws(() => stampBuildRelease({ root, commitSha: shaB }), /No se encontró/);
  // A malformed inline script must fail before publication, not just pass a grep.
  writeFileSync(join(root, "dist", "index.html"), "<script>window.2026 = '__IQBASKET_RELEASE_VALUE__';</script>");
  assert.throws(() => stampBuildRelease({ root, commitSha: shaB }), SyntaxError);
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log("Release freshness contract: OK");
