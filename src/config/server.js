export const xpGuild = "1586596716088529096";
export const xpRoles = [
  { xp: 2000000, role: "1586635166149779496" }, // Vampire Legend - 2M xp
  { xp: 1000000, role: "1586634545674059896" }, // Vampire Elite - 1M xp
  { xp: 750000, role: "1586634156971139093" }, // 750k xp
  { xp: 500000, role: "1586634135932244009" }, // 500k xp
  { xp: 250000, role: "1586633600844173332" }, // 250k xp
  { xp: 100000, role: "1586633542576644106" }, // 100k xp
  { xp: 50000, role: "1586633389018980402" }, // 50k xp
  { xp: 25000, role: "1586633336615608463" }, // 25k xp
  { xp: 10000, role: "1586632472500899881" }, // 10k xp
  { xp: 2400, role: "1586609585131888681" }, // Vampire Slayer 5
];

export const channel = "1586610910057730078";
export const verified = "1586602305891864618";
export const serverName = "Vampire Addicted";
export const updateCommandId = "1586640923226415114";

export function pendingId(env) {
  const id = env.NOT_VERIFIED_ROLE_ID ?? "1587441408497684581";
  if (
    !/^\d{17,20}$/.test(id) ||
    [xpGuild, verified].includes(id) ||
    xpRoles.some((t) => t.role === id)
  )
    throw new Error("Missing or invalid temporary role");
  return id;
}
