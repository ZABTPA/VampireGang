import { serverName } from "../config/server.js";

export const instructions = [
  "**Welcome to " + serverName + "!**",
  "Type `/verify` here, select **Vampire Gang**, enter your Minecraft Java username in **nick**, and press Enter.",
  "Example: `/verify nick:TimeDeo`",
  "Link Discord before verifying. Hypixel data is cached for 3 hours.",
  "",
  "If you haven’t linked Discord yet, go to **My Profile → Social Media → Discord** in the Hypixel lobby. Enter your Discord username without @, then run `/verify` again.",
  "Once verified, this channel will disappear and the server will open up. No minimum XP required.",
].join("\n");
