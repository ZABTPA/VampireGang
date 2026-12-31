import { api, Notice } from "./http.js";
import { cached } from "../storage/cache.js";

export function profileXP(data, uuid) {
  const profiles = data?.profiles;
  const profile =
    Array.isArray(profiles) &&
    (profiles.find((p) => p.selected === true) || (profiles.length === 1 && profiles[0]));
  const bosses = profile?.members?.[uuid]?.slayer?.slayer_bosses;
  if (!data?.success || !bosses || typeof bosses !== "object" || Array.isArray(bosses))
    throw new Notice(
      "Slayer data is unavailable for your active SkyBlock profile. Check your API settings and try again.",
    );
  const xp = Object.hasOwn(bosses, "vampire") ? bosses.vampire?.xp : 0;
  if (!Number.isSafeInteger(xp) || xp < 0)
    throw new Notice("Hypixel returned an invalid XP value. Try again later.");
  return { xp, profile: profile.cute_name || "SkyBlock" };
}

export function hypixel(path, query, env) {
  return api("Hypixel", "https://api.hypixel.net/v2/" + path + "?" + query, {
    headers: { "API-Key": env.HYPIXEL_KEY },
    redirect: "manual",
  });
}

export function playerData(db, env, { nick, uuid }) {
  return cached(
    db,
    nick ? "name:" + nick.toLowerCase() : "player:" + uuid,
    async () => {
      const result = await hypixel("player", nick ? "name=" + nick : "uuid=" + uuid, env);
      if (result?.throttle)
        throw new Notice("Hypixel is rate limiting requests. Try again in a minute.");
      const player = result?.player;
      const id = player?.uuid?.replaceAll("-", "").toLowerCase();
      const name = player?.displayname;
      if (!result?.success || !player) {
        if (nick) return;
        throw new Notice("Player not found on Hypixel.");
      }
      if (nick && (!/^[a-f0-9]{32}$/.test(id) || name?.toLowerCase() !== nick.toLowerCase()))
        return;
      if ((uuid && id !== uuid) || !/^[a-zA-Z0-9_]{3,16}$/.test(name ?? ""))
        throw new Notice("Could not retrieve your Minecraft username. Run /verify again.");
      return {
        uuid: id,
        name,
        linked: player.socialMedia?.links?.DISCORD?.trim().toLowerCase() ?? "",
      };
    },
    (data) => ["player:" + data.uuid, "name:" + data.name.toLowerCase()],
  );
}

export function playerStats(db, env, uuid) {
  return cached(db, "stats:" + uuid, async () =>
    profileXP(await hypixel("skyblock/profiles", "uuid=" + uuid, env), uuid),
  );
}

export function linkedName({ linked, name }, user) {
  const expected = user.username.toLowerCase();
  if (linked !== expected && linked !== expected + "#0")
    throw new Notice(
      "In the Hypixel lobby, go to My Profile → Social Media → Discord and enter your Discord username without the @. Wait for Hypixel to sync, then try again.",
      "link",
    );
  return name;
}
