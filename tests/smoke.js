import { globSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import assert from "node:assert/strict";
const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
const hex = (data) => Buffer.from(data).toString("hex");
let reply;
const uuid = "a".repeat(32);
let granted;
const lookups = [];
let held = ["1586602305891864618"];
const accessChanges = [];
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: ["src/index.js", ...globSync("src/*/*.js")].map((path) => ({
      path: path.replaceAll("\\", "/"),
      type: "ESModule",
    })),
    compatibilityDate: "2026-01-01",
    durableObjects: { SERVERS: { className: "VampServer", useSQLite: true } },
    bindings: {
      GUILD_ID: "1586596716088529096",
      DISCORD_PUBLIC_KEY: hex(await crypto.subtle.exportKey("raw", keys.publicKey)),
    },
    outboundService: async (req) => {
      const url = new URL(req.url);
      if (url.hostname === "api.hypixel.net") {
        lookups.push(url.pathname);
        if (url.pathname === "/v2/player")
          return Response.json({
            success: true,
            player: {
              uuid,
              displayname: "AlexMC",
              socialMedia: { links: { DISCORD: "testuser" } },
            },
          });
        if (url.search !== "?uuid=" + uuid) return new Response(null, { status: 400 });
        return Response.json({
          success: true,
          profiles: [
            {
              selected: true,
              cute_name: "Banana",
              members: { [uuid]: { slayer: { slayer_bosses: { vampire: { xp: 102000 } } } } },
            },
          ],
        });
      }
      if (url.pathname.endsWith("/members"))
        return Response.json([{ user: { id: "456" }, roles: held }]);
      if (url.pathname.endsWith("/members/456"))
        return Response.json({ roles: held, nick: "AlexMC" });
      if (url.pathname.endsWith("/members/456/roles/1586602305891864618") && req.method === "PUT") {
        accessChanges.push("verified");
        held.push("1586602305891864618");
        return new Response(null, { status: 204 });
      }
      if (
        url.pathname.endsWith("/members/456/roles/1587441408497684581") &&
        req.method === "DELETE"
      ) {
        accessChanges.push("removed pending");
        held = held.filter((r) => r !== "1587441408497684581");
        return new Response(null, { status: 204 });
      }
      if (url.pathname.endsWith("/members/456/roles/1586633542576644106") && req.method === "PUT") {
        granted = true;
        return new Response(null, { status: 204 });
      }
      if (url.pathname.includes("/webhooks/")) reply = await req.json();
      return Response.json({});
    },
  }),
);
async function post(data, bad = false) {
  const body = JSON.stringify(data);
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = await crypto.subtle.sign(
    "Ed25519",
    keys.privateKey,
    new TextEncoder().encode(ts + body),
  );
  const res = await mf.dispatchFetch("https://example.com/", {
    method: "POST",
    body: bad ? body + " " : body,
    headers: { "x-signature-timestamp": ts, "x-signature-ed25519": hex(signature) },
  });
  if (res.status === 200 && data.type !== 1 && [5, 6].includes((await res.clone().json()).type)) {
    for (let n = 0; !reply && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return bad ? res.status : res.json();
}
try {
  assert.equal(await post({ type: 1 }, true), 401);
  assert.deepEqual(await post({ type: 1 }), { type: 1 });
  const i = {
    type: 2,
    guild_id: "1586596716088529096",
    member: { user: { id: "456" }, roles: ["1586602305891864618"], permissions: "0" },
    data: { name: "panel" },
  };
  assert.equal((await post(i)).type, 4);
  i.member.permissions = "8";
  const panel = await post({ ...i, channel_id: "1586610910057730078", data: { name: "panel" } });
  assert.match(panel.data.content, /Welcome to Vampire Addicted/);
  assert.ok(panel.data.content.includes("Example: `/verify nick:TimeDeo`"));
  assert.equal(panel.data.components, undefined);
  assert.equal(panel.data.flags, undefined);
  const modal = await post({ ...i, type: 3, data: { custom_id: "open" } });
  assert.match(modal.data.content, /verify command/);
  for (const name of ["tier", "untier", "leaderboard"])
    assert.equal((await post({ ...i, data: { name } })).data.content, "Unknown command.");
  reply = undefined;
  assert.deepEqual(await post({ ...i, data: { name: "tiers" } }), { type: 5 });
  assert.match(reply.embeds[0].description, /1586633542576644106/);
  i.member.user.username = "testuser";
  for (const request of [
    { ...i, data: { name: "verify", options: [{ name: "nick", value: "AlexMC" }] } },
    { ...i, data: { name: "update" } },
    { ...i, type: 3, data: { custom_id: "update" } },
  ]) {
    reply = undefined;
    granted = false;
    assert.deepEqual(
      await post(request),
      request.data.name === "verify" ? { type: 5, data: { flags: 64 } } : { type: 5 },
    );
    assert.match(reply.embeds[0].description, /AlexMC/);
    assert.deepEqual(reply.allowed_mentions.parse, []);
    assert.match(JSON.stringify(reply.embeds), /102,000/);
    assert.equal(granted, true);
  }
  held = ["1587441408497684581"];
  const newcomer = {
    ...i,
    channel_id: "1586610910057730078",
    member: { ...i.member, permissions: "0", roles: held },
    data: { name: "verify", options: [{ name: "nick", value: "AlexMC" }] },
  };
  assert.equal((await post({ ...newcomer, channel_id: "other" })).data.flags, 64);
  assert.equal((await post({ ...newcomer, data: { name: "update" } })).type, 4);
  reply = undefined;
  assert.deepEqual(
    await post({ ...newcomer, data: { name: "verify", options: [{ name: "nick", value: "!" }] } }),
    { type: 5, data: { flags: 64 } },
  );
  assert.match(reply.embeds[0].description, /Minecraft Java username/);
  const retry = reply.components[0].components[0].custom_id;
  const form = await post({ ...newcomer, type: 3, data: { custom_id: retry } });
  assert.equal(form.type, 9);
  reply = undefined;
  assert.deepEqual(
    await post({
      ...newcomer,
      type: 5,
      data: { custom_id: form.data.custom_id, components: [{ component: { value: "AlexMC" } }] },
    }),
    { type: 5, data: { flags: 64 } },
  );
  assert.match(reply.embeds[0].title, /Verification successful/);
  assert.deepEqual(accessChanges, ["verified", "removed pending"]);
  assert.deepEqual(lookups, ["/v2/player", "/v2/skyblock/profiles"]);
  console.log("Discord signature, verification channel, role exchange, storage and replies OK");
} finally {
  await mf.dispose();
}
