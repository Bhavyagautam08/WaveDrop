import "dotenv/config";
import { createApp, log } from "./app.ts";
import { connectStore } from "./store.ts";

const {
  MONGODB_URI,
  JWT_SECRET,
  PORT = "3000",
  HOST = "127.0.0.1",
} = process.env;
if (!!MONGODB_URI !== !!JWT_SECRET)
  throw new Error(
    "Set MONGODB_URI and JWT_SECRET together or leave both unset for local-only mode.",
  );
const accounts =
  MONGODB_URI && JWT_SECRET
    ? { store: await connectStore(MONGODB_URI), secret: JWT_SECRET }
    : undefined;
const app = createApp(accounts);
app.listen(Number(PORT), HOST, () =>
  log.info(
    { port: PORT, host: HOST, accounts: !!accounts },
    "WaveDrop started",
  ),
);
