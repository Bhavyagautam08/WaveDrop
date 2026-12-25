import request from "supertest";
import { test, expect } from "vitest";
import { createApp } from "../server/app";
import type { User, Store } from "../server/store";
import type { Entry } from "../src/history";

const secret = "local-only-test-fixture-do-not-deploy";
function fixture() {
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
test("offline-first mode needs no account service", async () => {
  const app = createApp();
  await request(app).get("/api/status").expect(200, { accounts: false });
  await request(app).get("/api/transfers").expect(404);
});
test("registration, login and isolated transfer metadata", async () => {
  const { app, users } = fixture();
  const credentials = {
    email: "user@example.com",
    password: "example-password",
  };
  await request(app).post("/api/register").send(credentials).expect(201);
  expect(users[0].passwordHash).not.toContain(credentials.password);
  await request(app).post("/api/register").send(credentials).expect(409);
  await request(app)
    .post("/api/login")
    .send({ ...credentials, password: "wrong password" })
    .expect(401);
  const login = await request(app)
    .post("/api/login")
    .send(credentials)
    .expect(200);
  const auth = "Bearer " + login.body.token;
  const endpoint = "/api/transfers";
  await request(app).get(endpoint).expect(401);
  await request(app)
    .get(endpoint)
    .set("Authorization", auth + "oops")
    .expect(401);
  const meta = { mode: "Send", method: "speaker" };
  await request(app)
    .post(endpoint)
    .set("Authorization", auth)
    .send({ ...meta, photo: "data:" })
    .expect(400);
  await request(app)
    .post(endpoint)
    .set("Authorization", auth)
    .send(meta)
    .expect(201);
  const history = await request(app)
    .get(endpoint)
    .set("Authorization", auth)
    .expect(200);
  expect(history.body.entries).toMatchObject([meta]);
  const second = await request(app)
    .post("/api/register")
    .send({ ...credentials, email: "other@example.com" })
    .expect(201);
  await request(app)
    .get(endpoint)
    .set("Authorization", "Bearer " + second.body.token)
    .expect(200, { entries: [] });
});
test("login throttling applies even to malformed credentials", async () => {
  const { app } = fixture();
  for (let i = 0; i < 5; i++)
    await request(app).post("/api/login").send({}).expect(400);
  await request(app)
    .post("/api/login")
    .send({})
    .expect(429)
    .expect("Retry-After", /^[1-9]\d*$/);
});
