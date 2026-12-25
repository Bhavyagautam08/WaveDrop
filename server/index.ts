import "dotenv/config";
import { readFileSync } from "node:fs";
import { createServer as http } from "node:http";
import { createServer as https } from "node:https";
import { createApp, log } from "./app.ts";
import { connectStore } from "./store.ts";

const {
  MONGODB_URI,
  JWT_SECRET,
  PORT = "3000",
  HOST = "127.0.0.1",
  TLS_CERT,
  TLS_KEY,
} = process.env;
if (!!TLS_CERT !== !!TLS_KEY)
  throw new Error("Provide both TLS_CERT and TLS_KEY to use HTTPS.");
if (!!MONGODB_URI !== !!JWT_SECRET)
  throw new Error(
    "Set MONGODB_URI and JWT_SECRET together or leave both unset for local-only mode.",
  );
const accounts =
  MONGODB_URI && JWT_SECRET
    ? { store: await connectStore(MONGODB_URI), secret: JWT_SECRET }
    : undefined;
const app = createApp(accounts);
const server =
  TLS_CERT && TLS_KEY
    ? https({ cert: readFileSync(TLS_CERT), key: readFileSync(TLS_KEY) }, app)
    : http(app);
server.listen(Number(PORT), HOST, () =>
  log.info(
    { port: PORT, host: HOST, https: !!TLS_CERT, accounts: !!accounts },
    "WaveDrop started",
  ),
);
