import express from "express";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import pino from "pino";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Store } from "./store";
import { slidingWindowRateLimiter } from "./slidingWindowRateLimiter.js";

const auth = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(10).max(128),
});
const transfer = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("Send"), method: z.literal("speaker") }),
  z.strictObject({
    mode: z.literal("Receive"),
    method: z.enum(["microphone", "wav"]),
  }),
]);
export const log = pino({ level: process.env.LOG_LEVEL ?? "info" });
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}

type Accounts = { store: Store; secret: string };
export function createApp(accounts?: Accounts) {
  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          imgSrc: ["'self'", "blob:", "data:"],
          workerSrc: ["'self'"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );
  const perIP = (limit: number, windowMs = 60000) =>
    slidingWindowRateLimiter({ limit, windowMs });
  const api = express.Router();
  app.use("/api", api);
  api.use(perIP(100), express.json({ limit: "2kb" }));
  api.get("/status", (_, res) => {
    res.json({ accounts: !!accounts });
  });
  if (accounts) {
    const { store, secret } = accounts;
    if (secret.length < 32)
      throw new Error(
        "Set JWT_SECRET to a long random value (32+ characters).",
      );
    const session = (id: string) =>
      jwt.sign({ sub: id }, secret, {
        expiresIn: "12h",
        algorithm: "HS256",
        issuer: "wavedrop",
      });
    api.post("/register", perIP(5, 600000), async (req, res) => {
      const result = auth.safeParse(req.body);
      if (!result.success)
        return res
          .status(400)
          .json({
            error: "Enter an email and a password of 10 to 128 characters.",
          });
      const { email, password } = result.data;
      const salt = randomBytes(16).toString("hex");
      const passwordHash =
        salt + ":" + (await derive(password, salt)).toString("hex");
      try {
        const user = await store.register({ email, passwordHash });
        return res.status(201).json({ token: session(user.id) });
      } catch (error) {
        if ((error as { code?: number }).code === 11000)
          return res.status(409).json({ error: "Email already registered." });
        throw error;
      }
    });
    api.post("/login", perIP(5), async (req, res) => {
      const result = auth.safeParse(req.body);
      if (!result.success)
        return res
          .status(400)
          .json({ error: "Check the email and password format." });
      const { email, password } = result.data;
      const user = await store.find(email);
      const [salt, stored] = user?.passwordHash.split(":") ?? ["unknown", ""];
      const key = await derive(password, salt);
      if (!user || !timingSafeEqual(key, Buffer.from(stored, "hex")))
        return res.status(401).json({ error: "Incorrect email or password." });
      return res.json({ token: session(user.id) });
    });
    api.use("/transfers", (req, res, next) => {
      const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
      try {
        const claims = jwt.verify(token ?? "", secret, {
          issuer: "wavedrop",
          algorithms: ["HS256"],
        });
        if (typeof claims === "string" || !claims.sub) throw new Error();
        res.locals.id = claims.sub;
      } catch {
        return res
          .status(401)
          .json({ error: "Sign in again to sync your history." });
      }
      next();
    });
    api.get("/transfers", perIP(60), async (_, res) => {
      res.json({ entries: await store.recent(res.locals.id) });
    });
    api.post("/transfers", perIP(20), async (req, res) => {
      const info = transfer.safeParse(req.body);
      if (!info.success)
        return res
          .status(400)
          .json({ error: "Expected transfer mode and method only." });
      await store.save(res.locals.id, info.data);
      res.status(201).json({ saved: true });
    });
  }
  api.use((_, res) => {
    res.status(404).json({ error: "Service unavailable." });
  });
  app.use(express.static("dist"));
  const errors: express.ErrorRequestHandler = (err, req, res, _next) => {
    const status = err.status === 413 ? 413 : err.status === 400 ? 400 : 500;
    log.warn({ status, method: req.method }, "Request failed");
    res
      .status(status)
      .json({
        error: status === 500 ? "Service unavailable." : "Invalid request.",
      });
  };
  app.use(errors);
  return app;
}
