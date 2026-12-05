import express, { Router } from "express";
import { createPublicKey, verify } from "node:crypto";
import type { AppContext, AppOptions } from "../app";
import type { Advance, House } from "../betting";
import { handleInteraction, stepEmbed, type Interaction, type InteractionResponse } from "./commands";
import { discordConfig, discordStatus, type DiscordConfig } from "./config";
import { Gateway } from "./gateway";
import { discordAuthRouter } from "./oauth";

/**
 * Wires the Discord integration into the app: sign-in routes, slash commands over both transports, and match
 * results posted to a channel. Each part switches on by itself when its settings are present (see config.ts),
 * so a server with no Discord settings at all runs exactly as before.
 */

/** POST to Discord's REST API as the bot. Resolves to the HTTP status; never throws. */
async function botPost(cfg: DiscordConfig, path: string, body: unknown, auth = true): Promise<number> {
  try {
    const res = await fetch(`${cfg.api}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "DiscordBot (arena-house, 1)", ...(auth ? { authorization: `Bot ${cfg.botToken}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`[discord] ${path.replace(/\/interactions\/.*/, "/interactions/…")} answered ${res.status}`);
    return res.status;
  } catch (e) {
    console.error(`[discord] ${path.replace(/\/interactions\/.*/, "/interactions/…")} failed: ${(e as Error).message}`);
    return 0;
  }
}

/**
 * Interactions over HTTP. Discord signs each request with the application's Ed25519 key over the timestamp
 * and the exact body bytes, so the body is read raw and verified before it is parsed. An unsigned or badly
 * signed request gets 401, which is also how Discord checks the endpoint when it is first saved.
 */
function interactionsRouter(ctx: AppContext, cfg: DiscordConfig): Router {
  const r = Router();
  // A raw Ed25519 public key wrapped in the fixed SPKI header node expects.
  const key = /^[0-9a-f]{64}$/i.test(cfg.publicKey) ? createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(cfg.publicKey, "hex")]), format: "der", type: "spki" }) : null;
  r.post("/", express.raw({ type: "*/*", limit: "256kb" }), async (req, res) => {
    const sig = req.get("x-signature-ed25519") ?? "";
    const ts = req.get("x-signature-timestamp") ?? "";
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    let good = false;
    try {
      good = !!key && /^[0-9a-f]{128}$/i.test(sig) && verify(null, Buffer.concat([Buffer.from(ts), body]), key, Buffer.from(sig, "hex"));
    } catch {
      good = false;
    }
    if (!good) return void res.status(401).send("invalid request signature");
    let i: Interaction;
    try {
      i = JSON.parse(body.toString("utf8")) as Interaction;
    } catch {
      return void res.status(400).send("not JSON");
    }
    res.json(await handleInteraction(ctx, cfg, i));
  });
  return r;
}

/** What `createApp` needs to serve Discord: routers to mount, and `start()` for the parts that dial out. */
export function discord(env: NodeJS.ProcessEnv = process.env): { options: Pick<AppOptions, "v1" | "raw">; start(ctx: AppContext): { gateway: Gateway | null }; status: ReturnType<typeof discordStatus>; config: DiscordConfig } {
  const cfg = discordConfig(env);
  const status = discordStatus(cfg);
  return {
    config: cfg,
    status,
    options: {
      v1: [(ctx) => discordAuthRouter(ctx, cfg)],
      raw: status.httpInteractions ? [{ path: "/api/discord/interactions", router: (ctx) => interactionsRouter(ctx, cfg) }] : [],
    },
    start(ctx) {
      if (status.announcements) {
        // Posting results means the season is live, so the house opens with the server rather than on first use.
        ctx.house().onStep((a: Advance, house: House) => void botPost(cfg, `/channels/${cfg.channelId}/messages`, { embeds: [{ color: 0x4a6fa5, ...stepEmbed(a, house) }], allowed_mentions: { parse: [] } }));
      }
      let gateway: Gateway | null = null;
      if (status.gateway && env.DISCORD_GATEWAY !== "0") {
        gateway = new Gateway({
          token: cfg.botToken,
          url: env.DISCORD_GATEWAY_URL || "wss://gateway.discord.gg",
          onDispatch: (type, data) => {
            if (type !== "INTERACTION_CREATE") return;
            const i = data as Interaction;
            void handleInteraction(ctx, cfg, i)
              .catch((e): InteractionResponse => {
                console.error("[discord] command failed:", e);
                return { type: 4, data: { content: "Something went wrong on the game's server.", flags: 64, allowed_mentions: { parse: [] } } };
              })
              // The callback is authorised by the interaction's own token, not the bot's.
              .then((response) => botPost(cfg, `/interactions/${i.id}/${i.token}/callback`, response, false));
          },
        });
        gateway.start();
      }
      return { gateway };
    },
  };
}
