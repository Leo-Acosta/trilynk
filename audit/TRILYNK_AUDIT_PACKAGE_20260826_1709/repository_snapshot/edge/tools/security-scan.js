import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");
const ignoredDirs = new Set([".git", ".toolchain", "node_modules", "build", ".gradle", "data"]);
const suspicious = [
  /BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY/,
  /AIza[0-9A-Za-z_-]{20,}/,
  /api[_-]?key\s*[:=]\s*["'][^"']+["']/i,
  /secret\s*[:=]\s*["'][^"']+["']/i,
  /password\s*[:=]\s*["'][^"']+["']/i,
  /token\s*[:=]\s*["'][^"']+["']/i
];

const findings = [];
await scan(root);

if (findings.length > 0) {
  for (const finding of findings) {
    console.error(`${finding.file}:${finding.line}: ${finding.pattern}`);
  }
  process.exit(1);
}

console.log("TRILYNK security scan passed");

async function scan(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) {
        await scan(path.join(dir, entry.name));
      }
      continue;
    }
    if (!entry.isFile()) continue;
    const file = path.join(dir, entry.name);
    if (await isBinary(file)) continue;
    const content = await fs.readFile(file, "utf8");
    content.split(/\r?\n/).forEach((line, index) => {
      for (const pattern of suspicious) {
        if (pattern.test(line) && !line.includes("change-me-outside-repo")) {
          findings.push({ file, line: index + 1, pattern: pattern.toString() });
        }
      }
    });
  }
}

async function isBinary(file) {
  const handle = await fs.open(file, "r");
  try {
    const buffer = Buffer.alloc(512);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead).includes(0);
  } finally {
    await handle.close();
  }
}
