/**
 * Registers the game's slash command on ONE server (guild), which makes it usable there at once.
 *
 *   npx tsx scripts/discord-register.ts            show what would be sent, change nothing
 *   npx tsx scripts/discord-register.ts --apply    send it
 *   npx tsx scripts/discord-register.ts --remove   take the game's commands off that server again
 *
 * Needs DISCORD_APP_ID, DISCORD_BOT_TOKEN and DISCORD_GUILD_ID. It only ever writes the guild-scoped command
 * list of the application the token belongs to, on that one guild. It never touches global commands, and it
 * refuses to run if the token belongs to a different application than DISCORD_APP_ID, so a token pasted from
 * another bot cannot have its commands replaced by mistake.
 */
import "dotenv/config";
import { commandDefinition } from "../server/discord/commands";
import { discordConfig } from "../server/discord/config";

const cfg = discordConfig();
const mode = process.argv.includes("--apply") ? "apply" : process.argv.includes("--remove") ? "remove" : "show";
const missing = (["appId", "botToken", "guildId"] as const).filter((k) => !cfg[k]);
if (missing.length) {
  console.error(`Missing: ${missing.map((k) => ({ appId: "DISCORD_APP_ID", botToken: "DISCORD_BOT_TOKEN", guildId: "DISCORD_GUILD_ID" })[k]).join(", ")}`);
  process.exit(2);
}
const headers = { authorization: `Bot ${cfg.botToken}`, "content-type": "application/json", "user-agent": "DiscordBot (arena-house, 1)" };
const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${cfg.api}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
};

const me = await call("GET", "/oauth2/applications/@me");
if (me.status !== 200) {
  console.error(`Discord refused the bot token (HTTP ${me.status}).`);
  process.exit(1);
}
if (me.body.id !== cfg.appId) {
  console.error(`DISCORD_BOT_TOKEN belongs to the application "${me.body.name}", not to DISCORD_APP_ID. Nothing was changed.`);
  process.exit(1);
}
const path = `/applications/${cfg.appId}/guilds/${cfg.guildId}/commands`;
const existing = await call("GET", path);
if (existing.status !== 200) {
  console.error(`Could not read that server's commands (HTTP ${existing.status}). Is the app installed there with the applications.commands scope?`);
  process.exit(1);
}
const def = commandDefinition(cfg.command);
console.log(`Application: ${me.body.name}`);
console.log(`On that server now: ${existing.body.length ? existing.body.map((c: { name: string }) => `/${c.name}`).join(", ") : "no commands"}`);
console.log(`The game's command: /${def.name} ${def.options.map((o) => o.name).join(" | ")}`);
if (mode === "show") {
  console.log("\nNothing was changed. Run again with --apply to register it.");
  process.exit(0);
}
// The game owns exactly one guild command, by name. Anything else registered there is left alone.
const others = (existing.body as { name: string; id: string }[]).filter((c) => c.name !== def.name);
const mine = (existing.body as { name: string; id: string }[]).find((c) => c.name === def.name);
if (mode === "remove") {
  if (!mine) console.log("It was not registered.");
  else console.log((await call("DELETE", `${path}/${mine.id}`)).status === 204 ? `Removed /${def.name}.` : "Discord refused the removal.");
  process.exit(0);
}
const out = await call("POST", path, def);
if (out.status !== 200 && out.status !== 201) {
  console.error(`Discord refused the command (HTTP ${out.status}): ${JSON.stringify(out.body).slice(0, 400)}`);
  process.exit(1);
}
console.log(`\nRegistered /${def.name} (${out.status === 201 ? "new" : "updated"}).${others.length ? ` Left alone: ${others.map((c) => `/${c.name}`).join(", ")}.` : ""}`);
