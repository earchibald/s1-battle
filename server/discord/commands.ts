import { STOCK_ORDER } from "../../shared/bots/index";
import { WEAPONS } from "../../shared/build";
import type { Bet, Market } from "../../src/betting/book";
import { selectionText } from "../../src/betting/markets";
import { isComplete, seasonPhase, standings } from "../../src/season/season";
import type { AppContext } from "../app";
import type { Advance, House, User } from "../betting";
import { SCOPES, type Scope } from "../ports";
import { userForDiscord, type DiscordConfig, type DiscordUser } from "./config";

/**
 * The slash commands, as one function from an interaction to its response. It knows nothing about how the
 * interaction arrived (the gateway or a signed HTTP request) and touches the game only through the house, so
 * a Discord user and an API client are playing with exactly the same wallet, markets and rules.
 *
 * Everything hangs off one top-level command with subcommands, to take one line in a server's command list:
 *
 *   season            the table, the open round and when the next match is        (everyone sees the answer)
 *   odds [fixture]    prices for a match in the open round                        (everyone)
 *   board             bettors by balance                                          (everyone)
 *   bet               market, selection, stake                                    (only you)
 *   wallet            balance, open bets, your bot                                (only you)
 *   enter             put a bot in the next season: a weapon system and a callsign (only you)
 *   withdraw          take it out again                                           (only you)
 *   key               mint an API key to play from code                           (only you)
 *   advance           play the next match now; needs Manage Server                (everyone)
 *
 * A person is recognised by their Discord id. The first command that needs an account creates one, with the
 * same starting grant as any registration.
 */

export interface Interaction {
  id: string;
  /** 1 ping, 2 command, 4 autocomplete. */
  type: number;
  token?: string;
  guild_id?: string;
  member?: { user?: DiscordUser; permissions?: string };
  user?: DiscordUser;
  data?: { name?: string; options?: Option[] };
}
interface Option {
  name: string;
  type: number;
  value?: string | number | boolean;
  focused?: boolean;
  options?: Option[];
}
export interface Embed {
  title?: string;
  description?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
}
export interface Message {
  content?: string;
  embeds?: Embed[];
  flags?: number;
  allowed_mentions: { parse: [] };
}
export type InteractionResponse = { type: 1 } | { type: 4; data: Message } | { type: 8; data: { choices: { name: string; value: string }[] } };

const EPHEMERAL = 64;
const STEEL = 0x4a6fa5;
const AMBER = 0xd9902b;
const MANAGE_GUILD = 0x20n;
const ADMINISTRATOR = 0x8n;
const SUB = 1;
const STRING = 3;
const INTEGER = 4;

const odds = (price: number) => (price > 0 ? (price / 100).toFixed(2) : "n/a");
const say = (content: string, only = true): InteractionResponse => ({ type: 4, data: { content, flags: only ? EPHEMERAL : 0, allowed_mentions: { parse: [] } } });
const show = (embed: Embed, only = false): InteractionResponse => ({ type: 4, data: { embeds: [{ color: STEEL, ...embed }], flags: only ? EPHEMERAL : 0, allowed_mentions: { parse: [] } } });
const clip = (s: string, n = 100) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const when = (ms: number) => `<t:${Math.round(ms / 1000)}:R>`;

/** The command as Discord's registration endpoint wants it. `scripts/discord-register.ts` sends this. */
export function commandDefinition(name: string) {
  const sub = (n: string, description: string, options: unknown[] = []) => ({ type: SUB, name: n, description, options });
  return {
    name,
    type: 1,
    description: "Robot arena: the season, the odds and your bets",
    options: [
      sub("season", "The league table, the matches open for betting and when the next one is"),
      sub("odds", "Prices for a match in the open round", [{ type: STRING, name: "fixture", description: "Which match (default: the next one)", autocomplete: true }]),
      sub("board", "Bettors by balance"),
      sub("bet", "Place a bet with your play-money credits", [
        { type: STRING, name: "market", description: "What to bet on", required: true, autocomplete: true },
        { type: STRING, name: "selection", description: "Your pick", required: true, autocomplete: true },
        { type: INTEGER, name: "stake", description: "Credits to stake", required: true, min_value: 1, max_value: 100 },
      ]),
      sub("wallet", "Your balance, your open bets and your bot"),
      sub("enter", "Enter a bot in the next season", [
        { type: STRING, name: "weapon", description: "Its weapon system", required: true, choices: STOCK_ORDER.map((k) => ({ name: WEAPONS[k].label, value: k })) },
        { type: STRING, name: "callsign", description: "Its name: 3 to 16 capitals, digits, spaces or hyphens", required: true, min_length: 3, max_length: 16 },
      ]),
      sub("withdraw", "Take your bot out of future seasons"),
      sub("key", "Mint an API key to play from your own code", [
        { type: STRING, name: "can", description: "What the key may do", required: true, choices: [{ name: "bet and read my account", value: "account,bets" }, { name: "drive robots in matches", value: "drive" }, { name: "enter and change my bot", value: "account,bots" }, { name: "everything", value: SCOPES.join(",") }] },
        { type: STRING, name: "name", description: "A label so you can tell your keys apart", max_length: 40 },
      ]),
      sub("advance", "Play the next match now (needs Manage Server)"),
    ],
  };
}

/* ---- what the house looks like in a channel ---- */

export function seasonEmbed(house: House): Embed {
  const sb = house.sb;
  const table = standings(sb.season);
  const width = Math.max(...table.map((r) => r.id.length));
  const rows = table.map((r) => `${String(r.rank).padStart(2)}  ${r.id.padEnd(width)}  ${String(r.points).padStart(3)}  ${r.wins}`);
  const fields: Embed["fields"] = [];
  const round = isComplete(sb.season) ? [] : sb.round();
  if (round.length) fields.push({ name: house.pricing ? `Next up (pricing ${Math.round(house.pricing.progress * 100)}%)` : "Open for betting", value: round.map((f) => `**${f.label}**${sb.isLocked(f.id) ? " (locked)" : ""}\n${f.bots.join(" · ")}`).join("\n") });
  fields.push({ name: "Next match", value: house.nextMatchAt ? when(house.nextMatchAt) : "when the house is advanced", inline: true });
  return { title: `Season ${sb.seasonId.slice(1)} · ${seasonPhase(sb.season)}`, description: `\`\`\`\n ${"#".padEnd(2)} ${"BOT".padEnd(width)}  PTS  W\n${rows.join("\n")}\n\`\`\``, fields };
}

function oddsEmbed(house: House, fixtureId: string | null): Embed | string {
  const sb = house.sb;
  const round = isComplete(sb.season) ? [] : sb.round();
  const fx = fixtureId ? round.find((f) => f.id === fixtureId) : round[0];
  if (!fx) return round.length ? "That match is not in the open round." : "The season is over. A new one starts with the next advance.";
  const markets = sb.marketsFor(fx.id).filter((m) => m.kind === "match_win" || m.kind === "match_top2" || m.kind === "match_time");
  if (!markets.length) return `${fx.label} is still being priced. Try again in a few seconds.`;
  return {
    title: fx.label,
    description: fx.bots.join(" · "),
    fields: markets.map((m) => ({ name: `${m.label.split(" · ").pop()}${m.status === "open" ? "" : ` (${m.status})`}`, value: house.book.quote(m.id).map((q) => `${selectionText(m, q.selectionId)}  **${odds(q.price)}**`).join("\n"), inline: true })),
    footer: { text: "Decimal odds. 2.35 returns 235 for every 100 staked." },
  };
}

/** What a season step looks like when it is posted to a channel. */
export function stepEmbed(a: Advance, house: House): Embed {
  if ("started" in a) {
    return { color: AMBER, title: `Season ${a.started.slice(1)} begins`, description: house.sb.season.entrants.map((e) => `**${e.id}** · ${WEAPONS[e.build.kind].label}${e.owner ? ` · by ${e.owner.name}` : ""}`).join("\n"), footer: { text: "Markets open as soon as the first round is priced." } };
  }
  const place = ["🥇", "🥈", "🥉", "4."];
  const fields: Embed["fields"] = [];
  if (a.headlines.length) fields.push({ name: "What happened", value: clip(a.headlines.map((h) => `• ${h}`).join("\n"), 1000) });
  if (a.prizes.length) fields.push({ name: "Designer prizes", value: a.prizes.map((p) => `${p.handle} · ${p.bot} · ${p.amount} credits`).join("\n") });
  return { color: a.champion ? AMBER : STEEL, title: a.champion ? `${a.champion} wins the season` : a.label, description: a.order.map((id, i) => `${place[i] ?? `${i + 1}.`} ${id}`).join("\n"), fields };
}

const betLine = (house: House, b: Bet) => {
  const m = house.book.markets.get(b.marketId);
  return `${b.stake} on **${m ? selectionText(m, b.selectionId) : b.selectionId}** at ${odds(b.price)} · ${m?.label ?? b.marketId}`;
};

/* ---- the handler ---- */

function openMarkets(house: House): Market[] {
  return [...house.book.markets.values()].filter((m) => m.id.startsWith(`${house.sb.seasonId}/`) && m.status === "open");
}

function autocomplete(house: House, sub: Option): InteractionResponse {
  const opts = sub.options ?? [];
  const focused = opts.find((o) => o.focused);
  const typed = String(focused?.value ?? "").toLowerCase();
  let choices: { name: string; value: string }[] = [];
  if (focused?.name === "fixture") choices = (isComplete(house.sb.season) ? [] : house.sb.round()).map((f) => ({ name: clip(`${f.label}: ${f.bots.join(" · ")}`), value: f.id }));
  if (focused?.name === "market") choices = openMarkets(house).map((m) => ({ name: clip(m.label), value: m.id }));
  if (focused?.name === "selection") {
    const m = house.book.markets.get(String(opts.find((o) => o.name === "market")?.value ?? ""));
    if (m) choices = house.book.quote(m.id).filter((q) => q.price > 0).map((q) => ({ name: clip(`${selectionText(m, q.selectionId)} at ${odds(q.price)}`), value: q.selectionId }));
  }
  return { type: 8, data: { choices: choices.filter((c) => c.name.toLowerCase().includes(typed) && c.value.length <= 100).slice(0, 25) } };
}

export async function handleInteraction(ctx: AppContext, cfg: DiscordConfig, i: Interaction): Promise<InteractionResponse> {
  if (i.type === 1) return { type: 1 };
  const sub = i.data?.options?.find((o) => o.type === SUB);
  if ((i.type !== 2 && i.type !== 4) || i.data?.name !== cfg.command || !sub) return say("That is not a command this bot knows.");
  const house = ctx.house();
  if (i.type === 4) return autocomplete(house, sub);
  const arg = (name: string) => sub.options?.find((o) => o.name === name)?.value;
  const who = i.member?.user ?? i.user;

  /** The caller's house user, created on first use. */
  const player = (): User | string => (who ? userForDiscord(ctx, who) : "Discord did not say who you are.");

  switch (sub.name) {
    case "season":
      return show(seasonEmbed(house));

    case "odds": {
      const e = oddsEmbed(house, typeof arg("fixture") === "string" ? String(arg("fixture")) : null);
      return typeof e === "string" ? say(e) : show(e);
    }

    case "board": {
      const board = house.users.map((u) => ({ handle: u.handle, balance: house.book.balance(u.id) })).sort((a, b) => b.balance - a.balance).slice(0, 10);
      if (!board.length) return say("Nobody has an account yet. Any command that needs one creates it.");
      return show({ title: "Bettors by balance", description: board.map((b, n) => `${n + 1}. **${b.handle}** · ${b.balance}`).join("\n") });
    }

    case "bet": {
      const u = player();
      if (typeof u === "string") return say(u);
      const marketId = String(arg("market") ?? "");
      const selectionId = String(arg("selection") ?? "");
      // The interaction id is unique and Discord may deliver an interaction twice, so it is the idempotency key.
      const result = house.book.placeBet({ userId: u.id, key: `discord:${i.id}`, marketId, selectionId, stake: Number(arg("stake")) });
      if (!result.ok) return say(`Not placed: ${result.message}.${result.maxStake !== undefined ? ` The most you can stake there is ${result.maxStake}.` : ""}`);
      if (!result.duplicate) house.save();
      const b = result.bet;
      return say(`Bet placed: ${betLine(house, b)}.\nIt returns ${Math.floor((b.stake * b.price) / 100)} if it wins. Balance: ${house.book.balance(u.id)}.`);
    }

    case "wallet": {
      const u = player();
      if (typeof u === "string") return say(u);
      const bets = house.book.betsOf(u.id);
      const open = bets.filter((b) => b.status === "open");
      const last = bets.filter((b) => b.status !== "open").slice(-3).reverse();
      const e = house.entryOf(u.id);
      const fields: Embed["fields"] = [{ name: `Open bets (${open.length})`, value: open.length ? clip(open.slice(-8).map((b) => betLine(house, b)).join("\n"), 1000) : "none" }];
      if (last.length) fields.push({ name: "Lately", value: clip(last.map((b) => `${b.status} · ${betLine(house, b)} · paid ${b.payout}`).join("\n"), 1000) });
      fields.push({ name: "Your bot", value: e ? `**${e.build.name}** · ${WEAPONS[e.build.kind].label} · ${house.entryView(e).playing ? "playing this season" : "waiting for the next season"}` : "none entered" });
      return show({ title: `${u.handle} · ${house.book.balance(u.id)} credits`, fields }, true);
    }

    case "enter": {
      const u = player();
      if (typeof u === "string") return say(u);
      const out = house.submit(u, { name: String(arg("callsign") ?? ""), kind: String(arg("weapon") ?? "") });
      if (Array.isArray(out)) return say(`Not entered: ${out[0]}.`);
      return say(`**${out.build.name}** is entered with the stock ${WEAPONS[out.build.kind].label.toLowerCase()} build. It joins the league when the next season starts, and its prize money comes to your wallet. Tune it in the Garage or through the API.`);
    }

    case "withdraw": {
      const u = player();
      if (typeof u === "string") return say(u);
      return say(house.withdraw(u) ? "Withdrawn from future seasons. A copy already in this season plays it out." : "You have no bot entered.");
    }

    case "key": {
      const u = player();
      if (typeof u === "string") return say(u);
      const scopes = String(arg("can") ?? "").split(",").filter((s): s is Scope => (SCOPES as string[]).includes(s));
      if (!scopes.length) return say("Choose what the key may do.");
      if (ctx.auth.keysOf(u.id).length >= 20) return say("You already hold 20 keys. Revoke one through the API first (DELETE /api/v1/me/keys/{id}).");
      const { key, secret } = ctx.auth.mintKey(u.id, String(arg("name") ?? "from Discord").slice(0, 40) || "from Discord", scopes, null);
      return say(`Your key **${key.name}** (${key.scopes.join(", ")}). It is shown once, so copy it now:\n\`\`\`\n${secret}\n\`\`\`\nSend it as \`Authorization: Bearer <key>\`. The reference is at \`/api/docs/\` on the game's server.`);
    }

    case "advance": {
      let perms = 0n;
      try {
        perms = BigInt(i.member?.permissions ?? "0");
      } catch {
        perms = 0n;
      }
      if (!(perms & (MANAGE_GUILD | ADMINISTRATOR))) return say("Only someone who can manage this server may advance the season.");
      try {
        const step = await house.advance();
        // With a results channel set, the result is posted there for everyone; saying it twice would be noise.
        if (cfg.botToken && cfg.channelId) return say(`Done: ${"started" in step ? `season ${step.started.slice(1)} has started` : step.label}. The result is in <#${cfg.channelId}>.`);
        return show(stepEmbed(step, house));
      } catch (e) {
        return say(`The match could not be played: ${(e as Error).message}`);
      }
    }
  }
  return say("That is not a command this bot knows.");
}
