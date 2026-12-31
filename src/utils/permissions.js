import { channel, verified, pendingId } from "../config/server.js";

export function entryRule(i, env) {
  const name = i.type === 2 ? i.data.name : i.data.custom_id;
  const admin = Boolean(BigInt(i.member.permissions || 0) & 8n);
  if (name === "panel") {
    if (!admin) return "Only server administrators can use this command.";
    return i.channel_id === channel
      ? null
      : "Post the verification instructions in <#" + channel + "> only.";
  }
  if (i.channel_id === channel && !admin && !i.member.roles?.includes(pendingId(env)))
    return "This channel is for new members and admins only.";
  const hasAccess = i.member.roles?.includes(verified);
  if (name === "open" || (name === "verify" && i.type !== 2))
    return "Use the /verify command in <#" + channel + ">.";
  if (!hasAccess && (name !== "verify" || i.channel_id !== channel))
    return "First run /verify in <#" + channel + ">.";
  return null;
}
