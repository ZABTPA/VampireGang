import { serverName, updateCommandId } from "../config/server.js";

const red = 0xe74661,
  gold = 0xffb547,
  green = 0x37c78b;
const number = (n) => n.toLocaleString("en-US");
const role = (id) => "<@&" + id + ">";
const field = (name, value, inline = true) => ({ name, value, inline });
const button = (label, custom_id, disabled = false) => ({
  type: 2,
  style: 2,
  label,
  custom_id,
  disabled,
});
const row = (components) => ({ type: 1, components });
const update = "</update:" + updateCommandId + ">";
const safeName = (name) => "`" + name + "`";

function embed(color, title, description, fields = [], footer) {
  return { color, title, description, fields, ...(footer ? { footer: { text: footer } } : {}) };
}

function nextGoal(tiers, xp) {
  const next = tiers.filter((t) => t.xp > xp).at(-1);
  if (!next) return tiers.length ? "👑 Highest rank reached" : "No XP tiers configured.";
  const base = tiers.find((t) => t.xp <= xp)?.xp ?? 0;
  const percent = Math.min(99, Math.floor(((xp - base) * 100) / (next.xp - base)));
  const blocks = Math.floor(percent / 10);
  return (
    role(next.role) +
    "  ·  **" +
    number(next.xp - xp) +
    " XP** left\n" +
    "`" +
    "█".repeat(blocks) +
    "░".repeat(10 - blocks) +
    "` **" +
    percent +
    "%**"
  );
}

function playerCard(action, result, userId) {
  const { name, xp, profile, tiers, target, previous, warning } = result;
  const rank = target ? role(target) : "No XP role yet";
  const progress = field("Rank progress", nextGoal(tiers, xp), false);
  const stats = [field("Vampire Slayer XP", "**" + number(xp) + "**"), field("Rank", rank)];
  const note = warning ? "\n" + warning.trim() : "";
  if (action === "verify") {
    return embed(
      green,
      "✅ Verification successful!",
      "Welcome to **" + serverName + "**, " + safeName(name) + "!" + note,
      [...stats, field("SkyBlock profile", profile)],
      "Use /update after your next hunt.",
    );
  }
  const who = "<@" + userId + ">  ·  " + safeName(name) + "  ·  " + profile;
  const old = tiers.find((t) => t.role === previous);
  const current = tiers.find((t) => t.role === target);
  if (current && (old ? old.xp < current.xp : result.previousXp < current.xp)) {
    return embed(
      gold,
      "🎉 RANK UP!",
      who + "\nYou reached **" + number(xp) + " Vampire Slayer XP**!" + note,
      [
        field("Previous rank", previous ? role(previous) : "No XP role"),
        field("New rank", rank),
        progress,
      ],
    );
  }
  return embed(red, "🩸 Vampire Slayer", who + note, [...stats, progress]);
}

// Input is a plain data object. No Discord requests, persistent storage or bindings here.
export function render(action, result, userId) {
  const payload = { content: "", embeds: [], components: [], allowed_mentions: { parse: [] } };
  if (typeof result === "string") return { ...payload, content: result };
  if (result.kind === "player") {
    const card = playerCard(action, result, userId);
    if (result.expiresAt)
      card.description +=
        "\nNext XP refresh available <t:" + Math.ceil(result.expiresAt / 1000) + ":R>.";
    payload.embeds.push(card);
  } else if (result.kind === "tiers") {
    const lines = [...result.tiers]
      .reverse()
      .map((t) => "`" + number(t.xp).padStart(9) + "`  ┃  " + role(t.role));
    payload.embeds.push(
      embed(
        red,
        "🩸 Vampire Slayer Ranks",
        lines.join("\n") || "No XP tiers configured.",
        [],
        "Minimum XP  •  Use /update to claim your highest rank.",
      ),
    );
  } else if (result.kind === "partial") {
    payload.embeds.push(
      embed(
        gold,
        action === "verify" ? "Account verified · XP sync incomplete" : "XP sync incomplete",
        safeName(result.name) +
          " · " +
          result.message +
          "\nTry " +
          update +
          " again." +
          result.warning,
      ),
    );
  } else {
    const verify = action === "verify";
    const text =
      result.reason === "link"
        ? "Your Discord username doesn’t match the one on Hypixel.\n\n**1.** Join the Hypixel lobby.\n**2.** Open **My Profile → Social Media → Discord**.\n**3.** Enter your Discord username without @ and wait for it to sync."
        : result.message || "Please try again later.";
    payload.embeds.push(
      embed(red, verify ? "❌ Verification failed" : "Couldn’t complete /" + action, text),
    );
    if (result.reason === "link")
      payload.embeds[0].description += "\nDiscord link changes can take up to 3 hours to appear.";
    if (verify && result.retry)
      payload.components.push(row([button("↻ Try Again", "retry:" + userId)]));
  }
  return payload;
}
