import type { AppContext } from "../app";
import type { User } from "../betting";

/**
 * Everything the server knows about its Discord application, read from the environment. Each part of the
 * integration needs a different subset, so each asks for what it needs and stays off when that is missing:
 *
 *   sign-in (browser and Activity)   DISCORD_APP_ID + DISCORD_CLIENT_SECRET
 *   slash commands over the gateway  DISCORD_APP_ID + DISCORD_BOT_TOKEN
 *   slash commands over HTTP         DISCORD_PUBLIC_KEY (and an Interactions Endpoint URL set in the portal)
 *   match results in a channel       DISCORD_BOT_TOKEN + DISCORD_CHANNEL_ID
 *
 * DISCORD_TOKEN is deliberately not read: it is the name an unrelated bot's token was once stored under, and
 * this server must never act as that bot.
 */
export interface DiscordConfig {
  appId: string;
  clientSecret: string;
  botToken: string;
  publicKey: string;
  guildId: string;
  channelId: string;
  /** The top-level slash command. One command with subcommands keeps the server's command list short. */
  command: string;
  /** Discord's REST base. Overridden only by checks that stand in for Discord. */
  api: string;
  /** Where the browser is sent to approve sign-in. */
  authorizeUrl: string;
  /** The address people reach this server at, when it is not the one the request arrived on (dev behind Vite). */
  publicUrl: string;
}

export function discordConfig(env: NodeJS.ProcessEnv = process.env): DiscordConfig {
  const v = (k: string) => (env[k] ?? "").trim();
  return {
    appId: v("DISCORD_APP_ID"),
    clientSecret: v("DISCORD_CLIENT_SECRET"),
    botToken: v("DISCORD_BOT_TOKEN"),
    publicKey: v("DISCORD_PUBLIC_KEY"),
    guildId: v("DISCORD_GUILD_ID"),
    channelId: v("DISCORD_CHANNEL_ID"),
    command: v("DISCORD_COMMAND") || "arena",
    api: (v("DISCORD_API_BASE") || "https://discord.com/api/v10").replace(/\/$/, ""),
    authorizeUrl: v("DISCORD_AUTHORIZE_URL") || "https://discord.com/oauth2/authorize",
    publicUrl: v("PUBLIC_URL").replace(/\/$/, ""),
  };
}

/** What is switched on, for the log line at start-up and for GET /auth/providers. Never includes a secret. */
export function discordStatus(c: DiscordConfig) {
  return {
    signIn: !!(c.appId && c.clientSecret),
    gateway: !!(c.appId && c.botToken),
    httpInteractions: !!c.publicKey,
    announcements: !!(c.botToken && c.channelId),
  };
}

/** The part of a Discord user object this server uses. */
export interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
}

const SNOWFLAKE = /^[0-9]{5,25}$/;

/**
 * The house user behind a Discord account. The first time someone is seen they get a user, a wallet and a
 * handle made from their Discord username; after that the same Discord id is always the same user. `linkTo`
 * attaches the Discord account to an existing user instead (someone who registered a handle first), and fails
 * with a sentence if that Discord account already belongs to somebody else.
 */
export function userForDiscord(ctx: AppContext, d: DiscordUser, linkTo?: string): User | string {
  if (!d || typeof d.id !== "string" || !SNOWFLAKE.test(d.id) || typeof d.username !== "string") return "Discord did not say who this is";
  const house = ctx.house();
  const name = (typeof d.global_name === "string" && d.global_name.trim()) || d.username;
  const known = ctx.store.identity("discord", d.id);
  if (known) {
    const user = house.userById(known.userId);
    if (linkTo && linkTo !== known.userId) return "that Discord account is already linked to another player";
    if (user) {
      if (known.name !== name) ctx.store.link("discord", d.id, user.id, name, Date.now());
      return user;
    }
    // The identity outlived its user (a state file was replaced). Start again rather than strand the person.
  }
  const user = (linkTo ? house.userById(linkTo) : undefined) ?? house.provision(d.username);
  ctx.store.link("discord", d.id, user.id, name, Date.now());
  return user;
}
