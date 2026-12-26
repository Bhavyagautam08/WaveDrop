import { createApp } from "../server/app";
import type { User, Store } from "../server/store";
import type { Entry } from "../src/history";

const secret = "local-only-test-fixture-do-not-deploy";
export function fixture() {
  const users: User[] = [];
  const events = new Map<string, Entry[]>();
  const store: Store = {
    async register(data) {
      if (users.some((u) => u.email === data.email)) throw { code: 11000 };
      const user = { ...data, id: String(users.length) };
      users.push(user);
      return user;
    },
    async find(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async recent(id) {
      return events.get(id) ?? [];
    },
    async save(id, info) {
      events.set(id, [
        { ...info, createdAt: new Date().toISOString() },
        ...(events.get(id) ?? []),
      ]);
    },
  };
  return { app: createApp({ store, secret }), users };
}
