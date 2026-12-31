import { verified } from "../config/server.js";
import { choose } from "./tiers.js";
import { playerData, playerStats, linkedName } from "../services/hypixel.js";
import { syncMember } from "../services/discord.js";
import { Notice } from "../services/http.js";

export async function update(job, env, db, roster, pending, account) {
  const { user, nick, action } = job;
  const { serverRoster, tierKey, tiers } = roster;
  const key = "user:" + user.id;
  const old = await db.get(key);
  const uuid = account?.uuid ?? old?.uuid;
  if (!uuid) throw new Notice("Use /verify first.");
  const result = account?.name ? account : await playerData(db, env, { uuid });
  const name = linkedName(result, user);
  if (action === "verify" && name?.toLowerCase() !== nick.toLowerCase())
    throw new Notice(
      "Hypixel shows a different username. Log in to Hypixel with your current name and retry /verify.",
    );
  const { member, current, warning } = await syncMember(job, env, name, pending);
  const state = {
    uuid,
    tierKey,
    previous: !serverRoster || old?.tierKey === tierKey ? old?.previous || [] : [],
  };
  if (old?.uuid === uuid && old.score) state.score = old.score;
  await db.put(key, state);
  try {
    const stats = await playerStats(db, env, uuid);
    const target = choose(tiers, stats.xp);
    const previous = tiers.find((t) => current.roles.includes(t.role))?.role;
    const managed = new Set([...tiers.map((t) => t.role), ...state.previous]);
    const remove = current.roles.filter(
      (id) => id !== verified && id !== pending && managed.has(id) && id !== target,
    );
    state.previous = [...new Set([...remove, ...(target ? [target] : [])])];
    await db.put(key, state);
    if (target && !current.roles.includes(target)) await member("PUT", "/roles/" + target);
    for (const id of remove) await member("DELETE", "/roles/" + id);
    const score = { xp: stats.xp };
    await db.put(key, { uuid, tierKey, previous: target ? [target] : [], score });
    return {
      kind: "player",
      name,
      ...stats,
      tiers,
      target,
      previous,
      previousXp: state.score?.xp,
      warning,
    };
  } catch (e) {
    if (e instanceof Notice) return { kind: "partial", name, message: e.message, warning };
    throw e;
  }
}
