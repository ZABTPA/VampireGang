import { resolveMinecraft } from "../services/minecraft.js";
import { playerData } from "../services/hypixel.js";
import { Notice } from "../services/http.js";

export async function verify(nick, env, db) {
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(nick || ""))
    throw new Notice("Enter a Minecraft Java username with 3–16 characters.");
  const result = await playerData(db, env, { nick });
  return result ?? { uuid: await resolveMinecraft(nick) };
}
