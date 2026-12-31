import { xpGuild, pendingId, verified } from "../config/server.js";
import { api, Notice } from "./http.js";

export async function syncMember({ guild, user, action }, env, name, pending) {
  const member = (method, path = "", body) =>
    api("Discord", "https://discord.com/api/v10/guilds/" + guild + "/members/" + user.id + path, {
      method,
      headers: { Authorization: "Bot " + env.DISCORD_TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const current = await member("GET");
  if (!current.roles.includes(verified)) {
    if (action !== "verify") throw new Notice("Use /verify first.");
    if (current.pending) throw new Notice("Accept the server rules first, then retry /verify.");
    await member("PUT", "/roles/" + verified);
  }
  const nickname = name;
  let warning = "";
  if (current.roles.includes(pending)) {
    try {
      await member("DELETE", "/roles/" + pending);
    } catch {
      warning = "\nAccess granted. Run /update to retry removing the temporary role.";
    }
  }
  if (current.nick !== nickname) {
    try {
      await member("PATCH", "", { nick: nickname });
    } catch {
      warning +=
        "\nI couldn’t change your nickname. Ask an admin to check my permissions and role position.";
    }
  }
  return { member, current, warning };
}
// Only called with Discord's authenticated member list. Skip membership screening.
export async function memberJoined(event, env, addRole) {
  if (
    event.guild_id !== xpGuild ||
    !event.user?.id ||
    event.user.bot ||
    event.user.system ||
    event.pending
  )
    return;
  const pending = pendingId(env);
  if (!event.roles.includes(verified) && !event.roles.includes(pending))
    await addRole(event.user.id, pending);
}

export async function syncMembers(env) {
  if (env.GUILD_ID !== xpGuild) throw new Error("Unexpected guild");
  const base = "https://discord.com/api/v10/guilds/" + xpGuild + "/members";
  const pending = pendingId(env);
  const request = async (path, method = "GET") => {
    const res = await fetch(base + path, {
      method,
      redirect: "manual",
      headers: { Authorization: "Bot " + env.DISCORD_TOKEN },
      signal: AbortSignal.timeout(6000),
    });
    if (method !== "GET" && res.status === 404) return null;
    if (!res.ok) throw new Error("Discord member sync HTTP " + res.status);
    return method === "GET" ? res.json() : true;
  };
  let after = "0",
    checked = 0,
    changed = 0;
  for (;;) {
    const members = await request("?limit=1000&after=" + after);
    checked += members.length;
    for (const member of members) {
      if (member.user.bot || member.user.system || member.pending) continue;
      if (member.roles.includes(verified) && member.roles.includes(pending)) {
        if (await request("/" + member.user.id + "/roles/" + pending, "DELETE")) changed++;
      } else {
        await memberJoined({ ...member, guild_id: xpGuild }, env, async (id, role) => {
          if (await request("/" + id + "/roles/" + role, "PUT")) changed++;
        });
      }
      if (changed >= 15) return { checked, changed };
    }
    if (members.length < 1000) break;
    after = members.at(-1).user.id;
  }
  return { checked, changed };
}
