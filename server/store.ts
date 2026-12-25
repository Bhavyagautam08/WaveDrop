import mongoose from "mongoose";
import type { Entry } from "../src/history";

export type User = { id: string; email: string; passwordHash: string };
export type Store = {
  register: (user: Omit<User, "id">) => Promise<User>;
  find: (email: string) => Promise<User | null>;
  save: (id: string, info: Omit<Entry, "createdAt">) => Promise<void>;
  recent: (id: string) => Promise<Entry[]>;
};

const users = mongoose.model(
  "User",
  new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
  }),
);
const events = mongoose.model(
  "Transfer",
  new mongoose.Schema({
    owner: { type: mongoose.Schema.Types.ObjectId, required: true },
    mode: { type: String, enum: ["Send", "Receive"], required: true },
    method: {
      type: String,
      enum: ["wav", "speaker", "microphone"],
      required: true,
    },
    createdAt: { type: Date, default: Date.now, expires: "30d" },
  }).index({ owner: 1, createdAt: -1 }),
);

export async function connectStore(uri: string): Promise<Store> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([users.init(), events.init()]);
  return {
    async register(data) {
      const user = await users.create(data);
      return { id: String(user._id), ...data };
    },
    async find(email) {
      const user = await users.findOne({ email }).lean();
      return (
        user && {
          id: String(user._id),
          email: user.email,
          passwordHash: user.passwordHash,
        }
      );
    },
    async save(owner, data) {
      await events.create({ owner, ...data });
    },
    async recent(owner) {
      const rows = await events
        .find({ owner })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      return rows.map((row) => ({
        mode: row.mode as Entry["mode"],
        method: row.method as Entry["method"],
        createdAt: row.createdAt.toISOString(),
      }));
    },
  };
}
