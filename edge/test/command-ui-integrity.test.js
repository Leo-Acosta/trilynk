import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";

const htmlUrl = new URL("../public/command/index.html", import.meta.url);
const appUrl = new URL("../public/command/app.js", import.meta.url);

function staticIds(html) {
  return [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]);
}

test("command console has unique static element ids", async () => {
  const html = await fs.readFile(htmlUrl, "utf8");
  const ids = staticIds(html);
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  assert.deepEqual(duplicates, []);
});

test("every static event binding targets an element present in the command shell", async () => {
  const [html, app] = await Promise.all([
    fs.readFile(htmlUrl, "utf8"),
    fs.readFile(appUrl, "utf8")
  ]);
  const ids = new Set(staticIds(html));
  const boundIds = [...app.matchAll(/document\.getElementById\(["']([^"']+)["']\)\.addEventListener/g)]
    .map((match) => match[1]);
  const missing = [...new Set(boundIds.filter((id) => !ids.has(id)))];
  assert.deepEqual(missing, []);
});

test("network-sensitive controls use the single-flight guard", async () => {
  const app = await fs.readFile(appUrl, "utf8");
  assert.match(app, /runUiActionOnce\("video-health"/);
  assert.match(app, /runUiActionOnce\("air-link-transition"/);
});
