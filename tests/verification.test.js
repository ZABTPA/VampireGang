import test from "node:test";
import assert from "node:assert/strict";
import { channel, verified } from "../src/config/server.js";
import { memberJoined, syncMembers } from "../src/services/discord.js";
import { entryRule } from "../src/utils/permissions.js";
import { execute } from "../src/commands/index.js";
import { xpGuild } from "../src/config/server.js";

const pending = "99999999999999999";
const env = { NOT_VERIFIED_ROLE_ID: pending };
const uuid = "a".repeat(32);
const job = {
  guild: xpGuild,
  action: "verify",
  nick: "Example",
  user: { id: "123", username: "tester" },
};
const request = {
  type: 2,
  channel_id: channel,
  member: { roles: [pending] },
  data: { name: "verify" },
};
test("Scheduled sync only assigns newcomers and removes leftover temporary roles", async (t) => {
  const changes = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "GET")
      return Response.json([
        { user: { id: "a" }, roles: [] },
        { user: { id: "b" }, roles: [verified] },
        { user: { id: "c", bot: true }, roles: [] },
        { user: { id: "d" }, roles: [pending] },
        { user: { id: "e" }, roles: [verified, pending] },
        { user: { id: "f" }, pending: true, roles: [] },
      ]);
    changes.push([options.method, url.split("/members/")[1]]);
    return new Response(null, { status: 204 });
  });
  assert.deepEqual(await syncMembers({ ...env, GUILD_ID: xpGuild }), { checked: 6, changed: 2 });
  assert.deepEqual(changes, [
    ["PUT", "a/roles/" + pending],
    ["DELETE", "e/roles/" + pending],
  ]);
});
test("Join: grant once, skip bots, existing access and foreign guilds", async () => {
  const changes = [];
  const item = { guild_id: xpGuild, user: job.user, roles: [] };
  for (const event of [
    item,
    { ...item, roles: [pending] },
    { ...item, roles: [verified] },
    { ...item, user: { ...job.user, bot: true } },
    { ...item, guild_id: "other" },
  ]) {
    await memberJoined(event, env, (user, role) => changes.push([user, role]));
  }
  assert.deepEqual(changes, [["123", pending]]);
});
test("Only a slash command in the verification channel can open access", () => {
  assert.equal(entryRule(request, env), null);
  for (const i of [
    { ...request, type: 3, data: { custom_id: "open" } },
    { ...request, type: 5, data: { custom_id: "verify" } },
    { ...request, data: { name: "update" } },
    { ...request, channel_id: "elsewhere" },
  ])
    assert.match(entryRule(i, env), /verify/);
});
test("Only admins may post the instructions, only in the verification channel", () => {
  const panel = { ...request, data: { name: "panel" } };
  assert.match(entryRule(panel, env), /administrators/);
  const admin = { ...panel, member: { roles: [verified], permissions: "8" } };
  assert.equal(entryRule(admin, env), null);
  assert.match(entryRule({ ...admin, channel_id: "other" }, env), /only/);
});
test("Members without the pending role cannot use the private channel", () => {
  for (const roles of [[], [verified]])
    assert.match(entryRule({ ...request, member: { roles } }, env), /new members/);
  assert.equal(
    entryRule(
      { ...request, member: { roles: [verified] }, channel_id: "bots", data: { name: "update" } },
      env,
    ),
    null,
  );
});
function mock(t, { linked = "tester", xp = 3570, fail = "", roles = [pending, "other"] } = {}) {
  const db = new Map();
  db.put = db.set;
  const changes = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.includes("/player?"))
      return Response.json({
        success: true,
        player: {
          uuid,
          displayname: "Example",
          socialMedia: { links: { DISCORD: linked } },
        },
      });
    if (url.includes("/profiles?"))
      return fail === "stats"
        ? new Response(null, { status: 503 })
        : Response.json({
            success: true,
            profiles: [
              {
                selected: true,
                cute_name: "Banana",
                members: { [uuid]: { slayer: { slayer_bosses: { vampire: { xp } } } } },
              },
            ],
          });
    if (opts.method === "GET") return Response.json({ roles: [...roles], nick: null });
    if (opts.method === "PATCH") return new Response(null, { status: fail === "nick" ? 403 : 204 });
    const role = url.split("/").at(-1);
    if (fail === role) return new Response(null, { status: 403 });
    changes.push([opts.method, role]);
    if (opts.method === "PUT") roles.push(role);
    else roles.splice(roles.indexOf(role), 1);
    return new Response(null, { status: 204 });
  });
  return { db, roles, changes };
}
for (const xp of [0, 3570, 250000])
  test("Grant access and apply the right XP tier at " + xp, async (t) => {
    const { db, roles, changes } = mock(t, { xp });
    const message = await execute(job, env, db);
    assert.equal(message.kind, "player");
    assert.equal(message.xp, xp);
    assert.deepEqual(changes.slice(0, 2), [
      ["PUT", verified],
      ["DELETE", pending],
    ]);
    assert.deepEqual(roles, [
      "other",
      verified,
      ...(xp ? [xp === 3570 ? "1586609585131888681" : "1586633600844173332"] : []),
    ]);
    await execute({ ...job, action: "update" }, env, db);
    assert.equal(changes.length, xp ? 3 : 2);
  });
for (const fail of ["wrong", "missing", verified])
  test("Access stays closed on " + fail, async (t) => {
    const { db, roles } = mock(t, {
      linked: fail === "wrong" ? "somebody" : fail === "missing" ? "" : "tester",
      fail,
    });
    await assert.rejects(execute(job, env, db), /Social Media|Access denied/);
    assert.deepEqual(roles, [pending, "other"]);
    assert.equal(db.has("user:" + job.user.id), false);
  });
for (const fail of ["nick", "stats", pending])
  test("Partial failure reported after verification: " + fail, async (t) => {
    const { db, roles } = mock(t, { fail });
    const result = await execute(job, env, db);
    assert.ok(roles.includes(verified));
    assert.equal(roles.includes(pending), fail === pending);
    assert.match(result.warning || result.message, /retry removing|nickname|503/);
  });
test("XP settings cannot issue a verification role", async () => {
  const db = new Map([["tiers:xp-v2", [pending, verified].map((role) => ({ role, xp: 9999 }))]]);
  assert.deepEqual((await execute({ action: "tiers", guild: xpGuild }, env, db)).tiers, []);
});
