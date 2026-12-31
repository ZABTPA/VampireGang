export { VampServer } from "./storage/server.js";
import { entryRule } from "./utils/permissions.js";
import { instructions } from "./commands/panel.js";
import { syncMembers } from "./services/discord.js";
import { render } from "./utils/embeds.js";

const reply = (content, extra = {}) =>
  Response.json({ type: 4, data: { content, allowed_mentions: { parse: [] }, ...extra } });

async function valid(req, raw, key) {
  const stamp = req.headers.get("x-signature-timestamp");
  const sig = req.headers.get("x-signature-ed25519");
  if (
    !/^\d{10}$/.test(stamp) ||
    Math.abs(Date.now() / 1000 - Number(stamp)) > 300 ||
    !/^[a-f0-9]{128}$/i.test(sig) ||
    !/^[a-f0-9]{64}$/i.test(key)
  )
    return false;
  const bytes = (s) => Uint8Array.from(s.match(/../g), (v) => parseInt(v, 16));
  const pub = await crypto.subtle.importKey("raw", bytes(key), "Ed25519", false, ["verify"]);
  return crypto.subtle.verify("Ed25519", pub, bytes(sig), new TextEncoder().encode(stamp + raw));
}

async function finish(i, job, env) {
  let result;
  try {
    result = await env.SERVERS.getByName(job.guild).run(job);
  } catch {
    result = { kind: "error", message: "Something went wrong. Try again later." };
    console.error("Server operation failed", job.action);
  }
  const payload = render(job.action, result, job.user.id);
  const res = await fetch(
    "https://discord.com/api/v10/webhooks/" +
      i.application_id +
      "/" +
      i.token +
      "/messages/@original",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) console.error("Discord reply failed", res.status);
}

export default {
  async scheduled(_event, env) {
    const { checked, changed } = await syncMembers(env);
    console.log("Verification role sync", checked, changed);
  },
  async fetch(req, env, ctx) {
    if (req.method !== "POST") return new Response("Vampire Slayer bot", { status: 200 });
    const raw = await req.text();
    if (!(await valid(req, raw, env.DISCORD_PUBLIC_KEY)))
      return new Response("Unauthorized", { status: 401 });
    const i = JSON.parse(raw);
    if (i.type === 1) return Response.json({ type: 1 });
    const d = i.data ?? {};
    const retry = i.type === 3 && /^retry:(\d{1,20})$/.exec(d.custom_id);
    const form = i.type === 5 && /^reverify:(\d{1,20})$/.exec(d.custom_id);
    const control = retry || form;
    if (control && control[1] !== i.member?.user?.id)
      return reply("Use /verify to link your own account.", { flags: 64 });
    const action = retry || form ? "verify" : i.type === 2 ? d.name : d.custom_id;
    const visibility = action === "verify" || action === "open" ? { flags: 64 } : undefined;
    if (!i.guild_id || i.guild_id !== env.GUILD_ID || !i.member?.user)
      return reply("This bot is configured for a different server.", visibility);
    const denied = entryRule(control ? { ...i, type: 2, data: { name: action } } : i, env);
    if (denied)
      return action === "verify"
        ? reply("", {
            ...visibility,
            ...render(action, { kind: "error", message: denied }, i.member.user.id),
          })
        : reply(denied, visibility);
    if (retry)
      return Response.json({
        type: 9,
        data: {
          title: "Retry verification",
          custom_id: "reverify:" + i.member.user.id,
          components: [
            {
              type: 18,
              label: "Minecraft Java username",
              component: {
                type: 4,
                style: 1,
                custom_id: "nick",
                required: true,
                min_length: 3,
                max_length: 16,
              },
            },
          ],
        },
      });
    if (action === "panel") return reply(instructions);
    if (!["verify", "update", "tiers"].includes(action)) return reply("Unknown command.");
    const options = Object.fromEntries((d.options || []).map((o) => [o.name, o.value]));
    const job = {
      action,
      user: i.member.user,
      guild: i.guild_id,
      nick: (options.nick || d.components?.[0]?.component?.value || "").trim(),
    };
    ctx.waitUntil(finish(i, job, env).catch(() => console.error("Discord unavailable")));
    // Discord keeps this visibility when finish() edits the deferred response.
    return Response.json({ type: 5, data: visibility });
  },
};
