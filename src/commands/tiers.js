import { xpGuild, xpRoles, verified } from "../config/server.js";

export function choose(tiers, xp) {
  return tiers.find((t) => xp >= t.xp)?.role;
}

export async function loadTiers(guild, db, pending) {
  // The ten-role roster replaces v1, where the current 250k ID meant 200k.
  const serverRoster = guild === xpGuild;
  const tierKey = serverRoster ? "tiers:xp-v2" : "tiers";

  const tiers = ((await db.get(tierKey)) ?? (serverRoster ? xpRoles : [])).filter(
    (t) => t.role !== pending && t.role !== verified,
  );
  return { serverRoster, tierKey, tiers };
}
