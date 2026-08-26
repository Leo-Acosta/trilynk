import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";

const htmlUrl = new URL("../public/command/index.html", import.meta.url);
const appUrl = new URL("../public/command/app.js", import.meta.url);
const buildUrl = new URL("../public/command/build.json", import.meta.url);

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

test("shared time formatters required by the render cycle remain defined", async () => {
  const app = await fs.readFile(appUrl, "utf8");
  assert.match(app, /function formatTime\(value\)/);
  assert.match(app, /function formatTimestamp\(value\)/);
});

test("multimedia composer exposes review-first voice and video controls", async () => {
  const [html, app] = await Promise.all([
    fs.readFile(htmlUrl, "utf8"),
    fs.readFile(appUrl, "utf8")
  ]);
  for (const id of [
    "voice-note-preview",
    "voice-note-pause",
    "voice-note-send",
    "video-message-recorder",
    "video-message-preview",
    "video-message-pause",
    "video-message-camera",
    "video-message-send",
    "video-message-cancel"
  ]) assert.match(html, new RegExp(`id=["']${id}["']`));
  assert.match(app, /messageKind:\s*"VIDEO_MESSAGE"/);
  assert.match(app, /function sendVoiceNoteDraft\(/);
  assert.match(app, /function sendVideoMessageDraft\(/);
  assert.match(app, /function createLocalVideoThumbnail\(video\)/);
  assert.match(app, /if \(videoMessageState\.state !== "IDLE"\) discardVideoMessage\(\)/);
});

test("visual convergence remains loaded and the current application bundle is versioned", async () => {
  const [html, build] = await Promise.all([
    fs.readFile(htmlUrl, "utf8"),
    fs.readFile(buildUrl, "utf8").then(JSON.parse),
  ]);
  const fieldShell = html.indexOf("field-shell.css");
  const convergence = html.indexOf("gate-15-4.css");
  assert.ok(fieldShell >= 0);
  assert.ok(convergence > fieldShell);
  assert.ok(html.includes(`app.js?v=${build.build}`));
});
