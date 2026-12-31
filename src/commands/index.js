import { pendingId } from "../config/server.js";
import { Notice } from "../services/http.js";
import { loadTiers } from "./tiers.js";
import { verify } from "./verify.js";
import { update } from "./update.js";

export async function execute(job, env, db) {
  const { action, guild, nick } = job;
  if (!["tiers", "update", "verify"].includes(action)) throw new Notice("Unknown command.");
  const pending = pendingId(env);
  const roster = await loadTiers(guild, db, pending);
  if (action === "tiers") return { kind: "tiers", tiers: roster.tiers };
  const account = action === "verify" ? await verify(nick, env, db) : undefined;
  return update(job, env, db, roster, pending, account);
}
