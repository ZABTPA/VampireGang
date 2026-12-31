const { APPLICATION_ID, GUILD_ID, DISCORD_TOKEN } = process.env;
if (![APPLICATION_ID, GUILD_ID].every((id) => /^\d{17,20}$/.test(id)) || !DISCORD_TOKEN)
  throw Error("Set APPLICATION_ID, GUILD_ID and DISCORD_TOKEN in .dev.vars");

const admin = { default_member_permissions: "8" };
const commands = [
  {
    name: "verify",
    description: "Link your Minecraft account and update your role",
    options: [
      {
        type: 3,
        name: "nick",
        description: "Your Minecraft Java username",
        required: true,
        min_length: 3,
        max_length: 16,
      },
    ],
  },
  { name: "update", description: "Update your role based on your Vampire Slayer XP" },
  { name: "tiers", description: "View all Vampire Slayer XP tiers" },
  {
    name: "panel",
    description: "Post the /verify instructions in the verification channel",
    ...admin,
  },
];
for (const command of commands) {
  if (process.argv[2] && command.name !== process.argv[2]) continue;
  const send = () =>
    fetch(
      `https://discord.com/api/v10/applications/${APPLICATION_ID}/guilds/${GUILD_ID}/commands`,
      {
        method: "POST",
        headers: { Authorization: "Bot " + DISCORD_TOKEN, "Content-Type": "application/json" },
        body: JSON.stringify(command),
      },
    );
  let res = await send();
  for (let attempt = 0; res.status === 429 && attempt < 3; attempt++) {
    const { retry_after } = await res.json();
    await new Promise((resolve) => setTimeout(resolve, (Number(retry_after) || 5) * 1000 + 300));
    res = await send();
  }
  if (!res.ok) throw Error(`Discord ${res.status}: ${await res.text()}`);
  console.log("/" + command.name);
}
