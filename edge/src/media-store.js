export class InMemoryMediaSessionStore {
  constructor() {
    this.sessions = new Map();
  }

  save(session) {
    this.sessions.set(session.id, session);
    return session;
  }

  get(sessionId) {
    return this.sessions.get(sessionId) ?? null;
  }

  list() {
    return [...this.sessions.values()];
  }
}
