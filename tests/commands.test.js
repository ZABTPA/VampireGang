import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/utils/embeds.js";
import { choose } from "../src/commands/tiers.js";
import { xpRoles as tiers } from "../src/config/server.js";

const viewer = "123";
const role = (xp) => choose(tiers, xp);
const make = (xp, old, action = "update") =>
  render(
    action,
    {
      kind: "player",
      name: "Test_Player",
      profile: "Apple",
      xp,
      tiers,
      target: role(xp),
      previous: role(old),
      previousXp: old,
    },
    viewer,
  ).embeds[0];

test("Normal update measures progress between 100k and 250k", () => {
  const card = make(190000, 120000);
  assert.match(card.fields.at(-1).value, /60,000 XP/);
  assert.match(card.fields.at(-1).value, /██████░░░░.*60%/);
  assert.doesNotMatch(card.title, /RANK UP/);
});
test("A promotion shows both roles. Equal, lower and private results never announce a promotion", () => {
  const up = make(250000, 100000);
  assert.match(up.title, /RANK UP/);
  assert.ok(up.fields[0].value.includes(role(100000)));
  assert.ok(up.fields[1].value.includes(role(250000)));
  assert.match(make(2400, 0).title, /RANK UP/);
  assert.doesNotMatch(make(250000, 250000).title, /RANK UP/);
  assert.doesNotMatch(make(100000, 500000).title, /RANK UP/);
  assert.match(make(250000, 100000, "verify").title, /Verification successful/);
  assert.match(make(2000000, 1900000).fields.at(-1).value, /Highest rank/);
  assert.match(make(0, 0).fields.at(-1).value, /2,400 XP/);
});
test("All ten upper boundaries round down; no output contains undefined values", () => {
  for (const { xp } of tiers) {
    const current = make(xp - 1, xp - 1);
    assert.match(current.fields.at(-1).value, /99%/);
    assert.doesNotMatch(JSON.stringify(current), /NaN|undefined/);
  }
  const msg = render("tiers", { kind: "tiers", tiers }, viewer);
  for (const tier of tiers) assert.ok(msg.embeds[0].description.includes(tier.role));
  assert.deepEqual(msg.allowed_mentions.parse, []);
});
test("Verification errors and partial verification have different actions", () => {
  const error = render("verify", { kind: "error", reason: "link", retry: true }, viewer);
  assert.match(error.embeds[0].description, /Social Media/);
  assert.equal(error.components[0].components[0].custom_id, "retry:" + viewer);
  const partial = render(
    "verify",
    { kind: "partial", name: "Test", message: "API unavailable", warning: "" },
    viewer,
  );
  assert.match(partial.embeds[0].title, /Account verified/);
  assert.equal(partial.components.length, 0);
});
