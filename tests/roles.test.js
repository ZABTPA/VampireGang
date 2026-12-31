import test from "node:test";
import assert from "node:assert/strict";
import { execute } from "../src/commands/index.js";
import { profileXP } from "../src/services/hypixel.js";
import { choose } from "../src/commands/tiers.js";
import { resolveMinecraft } from "../src/services/minecraft.js";
import { xpGuild, xpRoles } from "../src/config/server.js";
import { render } from "../src/utils/embeds.js";
import { cleanCache } from "../src/storage/cache.js";
import { playerStats } from "../src/services/hypixel.js";
const uuid = "a".repeat(32);
const tiers = [
  { xp: 200000, role: "high" },
  { xp: 100000, role: "low" },
];
const profile = (xp) => ({
  success: true,
  profiles: [
    { selected: false },
    { selected: true, members: { [uuid]: { slayer: { slayer_bosses: { vampire: { xp } } } } } },
  ],
});

test("Highest inclusive threshold", () => {
  for (const [xp, role] of [
    [99999, undefined],
    [100000, "low"],
    [199999, "low"],
    [200000, "high"],
    [250000, "high"],
  ])
    assert.equal(choose(tiers, xp), role);
});
test("Missing data does not equal zero XP", () => {
  assert.throws(() => profileXP(profile(undefined), uuid));
  assert.throws(() => profileXP({ success: true, profiles: [] }, uuid));
  assert.equal(profileXP(profile(100000), uuid).xp, 100000);
});
const job = {
  action: "verify",
  guild: "123",
  user: { id: "456", username: "alex" },
  nick: "AlexMC",
};
function setup(t, linked = "alex", xp = 200000, fail = false, roles = ["low", "other"]) {
  const db = new Map([["tiers", tiers]]);
  db.put = db.set;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.includes("api.mojang.com")) return Response.json({ id: uuid, name: "AlexMC" });
    if (url.includes("/player?"))
      return Response.json({
        success: true,
        player: {
          uuid,
          displayname: "AlexMC",
          socialMedia: { links: { DISCORD: linked } },
        },
      });
    if (url.includes("/profiles?"))
      return Response.json(profile(typeof xp === "function" ? xp() : xp));
    calls.push(opts.method + " " + url.split("/members/")[1]);
    if (opts.method === "GET") return Response.json({ roles: [...roles, "1586602305891864618"] });
    if (opts.method === "PATCH") return Response.json({ nick: "AlexMC" });
    return new Response(null, { status: fail ? 403 : 204 });
  });
  return { db, calls };
}
test("403 on both official lookups still requires a matching Hypixel link", async (t) => {
  const db = new Map();
  db.put = db.set;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url);
    if (url.includes("api.hypixel.net"))
      return Response.json({
        success: true,
        player: {
          uuid: url.includes("?uuid=") ? uuid : undefined,
          displayname: "AlexMC",
          socialMedia: { links: { DISCORD: "another" } },
        },
      });
    assert.equal(options.headers, undefined);
    if (url.includes("playerdb.co"))
      return Response.json({ data: { player: { username: "AlexMC", raw_id: uuid } } });
    return new Response(null, { status: 403 });
  });
  await assert.rejects(execute(job, { HYPIXEL_KEY: "test" }, db), /Social Media/);
  assert.equal(requests.length, 5);
  assert.equal(db.has("user:456"), false);
});
test("All ten live server thresholds are inclusive, unique and listed", async () => {
  assert.deepEqual(
    xpRoles.map((t) => t.xp),
    [2000000, 1000000, 750000, 500000, 250000, 100000, 50000, 25000, 10000, 2400],
  );
  assert.equal(new Set(xpRoles.map((r) => r.role)).size, 10);
  for (const [i, tier] of xpRoles.entries()) {
    assert.equal(choose(xpRoles, tier.xp), tier.role);
    assert.equal(choose(xpRoles, tier.xp - 1), xpRoles[i + 1]?.role);
  }
  assert.equal(choose(xpRoles, 3570), "1586609585131888681");
  assert.equal(choose(xpRoles, 200000), "1586633542576644106");
  assert.equal(choose(xpRoles, 250000), "1586633600844173332");
  assert.equal(choose(xpRoles, 1000000), "1586634545674059896");
  assert.equal(choose(xpRoles, 2000000), "1586635166149779496");
  assert.equal(choose(xpRoles, 5000000), xpRoles[0].role);
  const db = new Map([["tiers:xp-v1", [{ xp: 200000, role: "1586633600844173332" }]]]);
  db.put = db.set;
  const list = render("tiers", await execute({ action: "tiers", guild: xpGuild }, {}, db)).embeds[0]
    .description;
  assert.equal(list.split("\n").length, 10);
  assert.match(list, /250,000.*<@&1586633600844173332>/);
  assert.ok(list.length <= 2000);
  assert.equal(db.has("tiers:xp-v2"), false);
  assert.equal(db.get("tiers:xp-v1").length, 1);
});
for (const xp of [2399, 2400, 200000, 249999, 250000, 750000, 2600000]) {
  test("Server verification and update preserve unrelated roles at " + xp, async (t) => {
    const old = ["1586633542576644106", "1586633600844173332"];
    const verified = "1586602305891864618";
    const { db, calls } = setup(t, "alex", xp, false, [...old, verified, "other"]);
    db.set("user:456", { tierKey: "tiers:xp-v1", previous: [verified] });
    for (const action of ["verify", "update"]) {
      calls.length = 0;
      await execute({ ...job, guild: xpGuild, action }, {}, db);
      const target = choose(xpRoles, xp);
      assert.deepEqual(calls.slice(2), [
        ...(target && !old.includes(target) ? ["PUT 456/roles/" + target] : []),
        ...old.filter((id) => id !== target).map((id) => "DELETE 456/roles/" + id),
      ]);
    }
  });
}
test("Verification binds UUID and only replaces XP role", async (t) => {
  const { db, calls } = setup(t);
  await execute(job, {}, db);
  assert.equal(fetch.mock.calls[0].arguments[0], "https://api.hypixel.net/v2/player?name=AlexMC");
  assert.equal(fetch.mock.calls[1].arguments[0].includes("discord.com"), true);
  assert.equal(db.get("user:456").uuid, uuid);
  assert.deepEqual(calls, ["GET 456", "PATCH 456", "PUT 456/roles/high", "DELETE 456/roles/low"]);
  calls.length = 0;
  await execute({ ...job, action: "update", nick: undefined }, {}, db);
  assert.equal(
    fetch.mock.calls.filter((c) => c.arguments[0].includes("api.hypixel.net")).length,
    2,
  );
  assert.equal(calls.at(-1), "DELETE 456/roles/low");
});
test("A single 404 does not prevent fallback", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) =>
    url.includes("mojang.com")
      ? new Response(null, { status: 404 })
      : Response.json({ id: uuid, name: "AlexMC" }),
  );
  assert.equal(await resolveMinecraft("AlexMC"), uuid);
});
test("Blocked services do not report a nonexistent name", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));
  await assert.rejects(resolveMinecraft("AlexMC"), /temporarily unavailable/);
});
test("Reject another player's name before modifying Discord", async (t) => {
  const { db, calls } = setup(t, "another");
  await assert.rejects(execute(job, {}, db), /Social Media/);
  assert.deepEqual(calls, []);
  assert.equal(db.has("user:456"), false);
});
test("Keep old role on failed grant", async (t) => {
  const { db, calls } = setup(t, "alex", 200000, true);
  assert.match((await execute(job, {}, db)).message, /Access denied/);
  assert.equal(calls.at(-1), "PUT 456/roles/high");
});
test("Removed commands cannot read or modify storage", async () => {
  for (const action of ["tier", "untier", "leaderboard"])
    await assert.rejects(execute({ action }, {}, {}), /Unknown command/);
});

const lookups = () =>
  fetch.mock.calls.map((c) => c.arguments[0]).filter((url) => url.includes("api.hypixel.net"));

test("Three-hour TTL is fixed, shared across commands, and refreshed on demand", async (t) => {
  let xp = 100000;
  const { db, calls } = setup(t, "alex", () => xp);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const first = await execute(job, {}, db);
  assert.equal(first.target, "low");
  xp = 200000;
  assert.equal(first.expiresAt, now + 10800000);
  assert.match(render("verify", first, "456").embeds[0].description, /Next XP refresh available/);
  now += 10799999;
  await execute({ ...job, nick: "alexmc" }, {}, db);
  const before = await execute({ ...job, action: "update" }, {}, db);
  assert.equal(before.target, "low");
  assert.equal(before.xp, 100000);
  assert.equal(lookups().length, 2);
  now++;
  assert.equal(lookups().length, 2);
  const next = await execute({ ...job, action: "update" }, {}, db);
  assert.equal(next.target, "high");
  assert.equal(next.xp, 200000);
  assert.deepEqual(calls.slice(-2), ["PUT 456/roles/high", "DELETE 456/roles/low"]);
  assert.equal(next.expiresAt, now + 10800000);
  assert.equal(lookups().length, 4);
  assert.ok(lookups()[2].endsWith("player?uuid=" + uuid));
  await execute(job, {}, db);
  assert.equal(lookups().length, 4);
});

test("Concurrent callers share lookups but never share permission to verify", async (t) => {
  const { db, calls } = setup(t);
  const other = { ...job, user: { id: "789", username: "bob" } };
  await Promise.all([execute(job, {}, db), assert.rejects(execute(other, {}, db), /Social Media/)]);
  await assert.rejects(execute(other, {}, db), /Social Media/);
  assert.equal(lookups().length, 2);
  assert.equal(db.has("user:789"), false);
  assert.ok(calls.every((call) => !call.includes("789")));
});

test("Failed and malformed XP responses are retried, zero XP is cached by UUID", async (t) => {
  const db = new Map();
  db.put = db.set;
  const responses = [
    new Response(null, { status: 503 }),
    Response.json(profile(undefined)),
    Response.json(profile(0)),
    Response.json(profile(2400)),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  await assert.rejects(playerStats(db, {}, uuid), /503/);
  await assert.rejects(playerStats(db, {}, uuid), /invalid XP/);
  assert.equal((await playerStats(db, {}, uuid)).xp, 0);
  assert.equal((await playerStats(db, {}, uuid)).xp, 0);
  await assert.rejects(playerStats(db, {}, "b".repeat(32)), /unavailable/);
  assert.equal(lookups().length, 4);
});

test("Cleanup removes expired data without network calls and keeps account links", async (t) => {
  const { db } = setup(t);
  let alarm = null;
  db.setAlarm = (at) => {
    alarm = at;
  };
  db.getAlarm = () => alarm;
  db.list = ({ prefix }) => new Map([...db].filter(([key]) => key.startsWith(prefix)).sort());
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  await execute(job, {}, db);
  assert.equal(alarm, now + 10800000);
  now = alarm;
  await cleanCache(db);
  assert.deepEqual([...db.keys()], ["tiers", "user:456"]);
  assert.equal(lookups().length, 2);
});
