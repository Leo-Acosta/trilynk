import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const ROLE_PERMISSIONS = {
  operator: ["chat:send", "mission:write", "mission:view", "media:signal", "lora:sos", "security:view"],
  supervisor: [
    "chat:send",
    "mission:write",
    "mission:view",
    "mission:configure",
    "mission:activate",
    "plan:publish",
    "media:signal",
    "lora:sos",
    "security:view",
    "audit:view",
    "air:command",
    "report:export"
  ],
  admin: [
    "chat:send",
    "mission:write",
    "mission:view",
    "mission:configure",
    "mission:activate",
    "plan:publish",
    "media:signal",
    "lora:sos",
    "security:view",
    "audit:view",
    "air:command",
    "report:export",
    "operators:admin",
    "security:mode"
  ]
};

export class LocalAuthService {
  constructor({
    sessionTtlMs = 30 * 60 * 1000,
    lockoutMs = 5 * 60 * 1000,
    maxFailedAttempts = 5,
    users = defaultUsers(),
    usersFile = null
  } = {}) {
    this.sessionTtlMs = sessionTtlMs;
    this.lockoutMs = lockoutMs;
    this.maxFailedAttempts = maxFailedAttempts;
    this.usersFile = usersFile;
    this.users = users.map(normalizeUser);
    this.sessions = new Map();
    this.failures = new Map();
  }

  async init() {
    if (!this.usersFile) return;
    await fs.mkdir(path.dirname(this.usersFile), { recursive: true });
    try {
      const stored = JSON.parse(await fs.readFile(this.usersFile, "utf8"));
      this.users = stored.users.map((user) => ({ ...user, source: "local-file" }));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.saveUsers();
    }
  }

  login({ username, passphrase }) {
    const lock = this.lockStatus(username);
    if (lock.locked) {
      return { ok: false, error: "operator_locked", lockedUntil: lock.lockedUntil };
    }

    const user = this.users.find((candidate) => candidate.username === username);
    if (!user || !verifyPassphrase(passphrase ?? "", user)) {
      const failed = this.registerFailure(username);
      return { ok: false, error: failed.locked ? "operator_locked" : "invalid_credentials" };
    }

    this.failures.delete(username);
    const now = Date.now();
    const session = {
      id: randomToken(),
      csrfToken: randomToken(),
      username: user.username,
      role: user.role,
      permissions: permissionsFor(user.role),
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + this.sessionTtlMs).toISOString()
    };
    this.sessions.set(session.id, session);
    return { ok: true, session };
  }

  logout(sessionId) {
    if (sessionId) {
      this.sessions.delete(sessionId);
    }
  }

  authenticate(req) {
    const sessionId = readSessionId(req);
    if (!sessionId) {
      return { ok: false, statusCode: 401, error: "auth_required" };
    }
    const session = this.sessions.get(sessionId);
    if (!session) {
      return { ok: false, statusCode: 401, error: "session_not_found" };
    }
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      this.sessions.delete(sessionId);
      return { ok: false, statusCode: 401, error: "session_expired" };
    }
    return { ok: true, session, sessionId };
  }

  verifyCsrf(req, session) {
    const token = req.headers["x-csrf-token"];
    return typeof token === "string" && timingSafeEqual(token, session.csrfToken);
  }

  hasPermission(session, permission) {
    return Boolean(session?.permissions?.includes(permission));
  }

  requirePermission(session, permission) {
    if (!this.hasPermission(session, permission)) {
      return { ok: false, statusCode: 403, error: "permission_denied", permission };
    }
    return { ok: true };
  }

  canAccess(session, minimumRole = "operator") {
    const rank = { operator: 1, supervisor: 2, admin: 3 };
    return rank[session?.role] >= rank[minimumRole];
  }

  listOperators() {
    return this.users.map((user) => ({
      username: user.username,
      role: user.role,
      source: user.source,
      permissions: permissionsFor(user.role),
      lockedUntil: this.lockStatus(user.username).lockedUntil,
      activeSessions: [...this.sessions.values()].filter((session) => session.username === user.username).length,
      lastAccessAt: this.latestSessionFor(user.username)?.createdAt ?? null
    }));
  }

  securityPosture() {
    return {
      sessionTtlMs: this.sessionTtlMs,
      lockoutMs: this.lockoutMs,
      maxFailedAttempts: this.maxFailedAttempts,
      activeSessions: this.sessions.size,
      configuredUsers: this.users.length,
      defaultCredentialUsers: this.users.filter((user) => user.source === "default-local").length,
      persistentUserStore: Boolean(this.usersFile)
    };
  }

  async changePassphrase({ username, passphrase }) {
    const user = this.users.find((candidate) => candidate.username === username);
    if (!user) return { ok: false, error: "operator_not_found" };
    Object.assign(user, hashPassphrase(passphrase));
    user.source = this.usersFile ? "local-file" : "memory";
    await this.saveUsers();
    this.sessions.forEach((session, sessionId) => {
      if (session.username === username) this.sessions.delete(sessionId);
    });
    return { ok: true };
  }

  publicSession(session) {
    return {
      username: session.username,
      role: session.role,
      permissions: session.permissions,
      expiresAt: session.expiresAt,
      csrfToken: session.csrfToken
    };
  }

  latestSessionFor(username) {
    return [...this.sessions.values()]
      .filter((session) => session.username === username)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
  }

  lockStatus(username) {
    const failure = this.failures.get(username);
    if (!failure?.lockedUntil) return { locked: false, lockedUntil: null };
    if (failure.lockedUntil <= Date.now()) {
      this.failures.delete(username);
      return { locked: false, lockedUntil: null };
    }
    return { locked: true, lockedUntil: new Date(failure.lockedUntil).toISOString() };
  }

  registerFailure(username) {
    const current = this.failures.get(username) ?? { count: 0 };
    const count = current.count + 1;
    const locked = count >= this.maxFailedAttempts;
    this.failures.set(username, {
      count,
      lockedUntil: locked ? Date.now() + this.lockoutMs : null
    });
    return { count, locked };
  }

  async saveUsers() {
    if (!this.usersFile) return;
    await fs.writeFile(this.usersFile, JSON.stringify({
      version: 1,
      users: this.users.map(({ username, role, salt, passphraseHash, source }) => ({
        username,
        role,
        salt,
        passphraseHash,
        source
      }))
    }, null, 2));
  }
}

export function sessionCookie(session, maxAgeSeconds) {
  return [
    `trilynk_session=${session.id}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`
  ].join("; ");
}

export function expiredSessionCookie() {
  return "trilynk_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0";
}

export function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] ?? [];
}

function defaultUsers() {
  return [
    {
      username: process.env.TRILYNK_OPERATOR_USER ?? "operator",
      passphrase: process.env.TRILYNK_OPERATOR_PASSPHRASE ?? "<REDACTED_TEST_CREDENTIAL>",
      role: "operator"
    },
    {
      username: process.env.TRILYNK_SUPERVISOR_USER ?? "supervisor",
      passphrase: process.env.TRILYNK_SUPERVISOR_PASSPHRASE ?? "<REDACTED_TEST_CREDENTIAL>",
      role: "supervisor"
    },
    {
      username: process.env.TRILYNK_ADMIN_USER ?? "admin",
      passphrase: process.env.TRILYNK_ADMIN_PASSPHRASE ?? "<REDACTED_TEST_CREDENTIAL>",
      role: "admin"
    }
  ];
}

function normalizeUser(user) {
  if (user.salt && user.passphraseHash) {
    return { ...user, source: user.source ?? "local-file" };
  }
  return {
    username: user.username,
    role: user.role,
    source: user.source ?? "default-local",
    ...hashPassphrase(user.passphrase)
  };
}

function hashPassphrase(passphrase) {
  const salt = randomToken();
  return {
    salt,
    passphraseHash: crypto.pbkdf2Sync(String(passphrase), salt, 120_000, 32, "sha256").toString("hex")
  };
}

function verifyPassphrase(passphrase, user) {
  const candidate = crypto.pbkdf2Sync(String(passphrase), user.salt, 120_000, 32, "sha256").toString("hex");
  return timingSafeEqual(candidate, user.passphraseHash);
}

function readSessionId(req) {
  const bearer = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (bearer) return bearer;
  const cookieHeader = req.headers.cookie ?? "";
  const match = cookieHeader.match(/(?:^|;\s*)trilynk_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function randomToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function timingSafeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}
