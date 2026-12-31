import { Notice } from "./http.js";

export async function resolveMinecraft(nick) {
  const sources = [
    "https://api.mojang.com/users/profiles/minecraft/",
    "https://api.minecraftservices.com/minecraft/profile/lookup/name/",
    "https://playerdb.co/api/player/minecraft/",
  ];
  let missing = 0;
  for (const base of sources) {
    try {
      const res = await fetch(base + nick, {
        redirect: "manual",
        signal: AbortSignal.timeout(3000),
      });
      if (res.status === 404 || res.status === 204) {
        missing++;
        continue;
      }
      if (!res.ok) continue;
      const data = await res.json();
      const player = data?.data?.player;
      const name = player?.username ?? data?.name;
      const id = (player?.raw_id ?? data?.id)?.replaceAll("-", "");
      if (name?.toLowerCase() === nick.toLowerCase() && /^[a-f0-9]{32}$/i.test(id))
        return id.toLowerCase();
    } catch {
      // Try the next provider on network errors or malformed responses.
    }
  }
  if (missing >= 2) throw new Notice("Minecraft username not found. Check the spelling.");
  throw new Notice("Minecraft username lookup is temporarily unavailable. Try again in a minute.");
}
