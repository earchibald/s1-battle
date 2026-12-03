import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Scope } from "./ports";

/**
 * Who people are, and what they hold to prove it: identities from sign-in providers, API keys and sessions.
 * It lives in SQLite beside the house's state file. Money is deliberately not here: balances stay in the
 * hash-chained ledger, and a user is still the `u-…` id the ledger knows. Losing this file loses sign-ins,
 * never credits.
 *
 * Only hashes of keys and sessions are stored, so reading the file does not let anyone act as a user.
 */

export interface Identity {
  provider: string;
  /** The provider's own id for the person (a Discord user id). */
  subject: string;
  userId: string;
  /** The name the provider last gave us, for display only. */
  name: string;
  createdAt: number;
}

export interface KeyRow {
  id: string;
  userId: string;
  name: string;
  scopes: Scope[];
  createdAt: number;
  lastUsedAt: number | null;
  expiresAt: number | null;
}

export interface SessionRow {
  userId: string;
  via: string;
  createdAt: number;
  expiresAt: number;
}

type Row = Record<string, string | number | null>;

const SCHEMA = [
  "pragma journal_mode = wal",
  `create table if not exists identities (
     provider text not null, subject text not null, user_id text not null, name text not null, created_at integer not null,
     primary key (provider, subject)
   ) strict`,
  "create index if not exists identities_user on identities (user_id)",
  `create table if not exists api_keys (
     id text primary key, user_id text not null, name text not null, hash text not null unique, scopes text not null,
     created_at integer not null, last_used_at integer, expires_at integer, revoked_at integer
   ) strict`,
  "create index if not exists api_keys_user on api_keys (user_id)",
  `create table if not exists sessions (
     hash text primary key, user_id text not null, via text not null, created_at integer not null, expires_at integer not null
   ) strict`,
];

export class Store {
  private db: DatabaseSync;

  /** `file` may be ":memory:" for tests. */
  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    for (const sql of SCHEMA) {
      const st = this.db.prepare(sql);
      // The pragma answers with a row; the rest answer with nothing.
      if (sql.startsWith("pragma")) st.get();
      else st.run();
    }
  }

  close() {
    this.db.close();
  }

  /* ---- identities ---- */

  private identityRow(r: Row): Identity {
    return { provider: String(r.provider), subject: String(r.subject), userId: String(r.user_id), name: String(r.name), createdAt: Number(r.created_at) };
  }

  identity(provider: string, subject: string): Identity | null {
    const r = this.db.prepare("select * from identities where provider = ? and subject = ?").get(provider, subject) as Row | undefined;
    return r ? this.identityRow(r) : null;
  }

  identitiesOf(userId: string): Identity[] {
    return (this.db.prepare("select * from identities where user_id = ? order by created_at").all(userId) as Row[]).map((r) => this.identityRow(r));
  }

  /**
   * Attach a provider identity to a user, or refresh one already attached. Callers decide whether an identity
   * may move to another user; this only records the answer.
   */
  link(provider: string, subject: string, userId: string, name: string, now: number): void {
    this.db
      .prepare("insert into identities (provider, subject, user_id, name, created_at) values (?, ?, ?, ?, ?) on conflict (provider, subject) do update set name = excluded.name, user_id = excluded.user_id")
      .run(provider, subject, userId, name, now);
  }

  /* ---- API keys ---- */

  private keyRow(r: Row): KeyRow {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      scopes: String(r.scopes).split(",").filter(Boolean) as Scope[],
      createdAt: Number(r.created_at),
      lastUsedAt: r.last_used_at === null ? null : Number(r.last_used_at),
      expiresAt: r.expires_at === null ? null : Number(r.expires_at),
    };
  }

  addKey(k: { id: string; userId: string; name: string; hash: string; scopes: Scope[]; createdAt: number; expiresAt: number | null }): KeyRow {
    this.db.prepare("insert into api_keys (id, user_id, name, hash, scopes, created_at, expires_at) values (?, ?, ?, ?, ?, ?, ?)").run(k.id, k.userId, k.name, k.hash, k.scopes.join(","), k.createdAt, k.expiresAt);
    return { id: k.id, userId: k.userId, name: k.name, scopes: k.scopes, createdAt: k.createdAt, lastUsedAt: null, expiresAt: k.expiresAt };
  }

  /** Live keys only: revoked and expired ones are not listed. */
  keysOf(userId: string, now: number): KeyRow[] {
    const rows = this.db.prepare("select * from api_keys where user_id = ? and revoked_at is null and (expires_at is null or expires_at > ?) order by created_at").all(userId, now) as Row[];
    return rows.map((r) => this.keyRow(r));
  }

  /** The live key with this hash, or null. */
  keyByHash(hash: string, now: number): KeyRow | null {
    const r = this.db.prepare("select * from api_keys where hash = ? and revoked_at is null and (expires_at is null or expires_at > ?)").get(hash, now) as Row | undefined;
    return r ? this.keyRow(r) : null;
  }

  touchKey(id: string, now: number): void {
    this.db.prepare("update api_keys set last_used_at = ? where id = ?").run(now, id);
  }

  /** True when a live key of this user was revoked. */
  revokeKey(userId: string, id: string, now: number): boolean {
    return Number(this.db.prepare("update api_keys set revoked_at = ? where id = ? and user_id = ? and revoked_at is null").run(now, id, userId).changes) > 0;
  }

  /* ---- sessions ---- */

  addSession(hash: string, userId: string, via: string, now: number, expiresAt: number): void {
    this.db.prepare("insert into sessions (hash, user_id, via, created_at, expires_at) values (?, ?, ?, ?, ?)").run(hash, userId, via, now, expiresAt);
  }

  session(hash: string, now: number): SessionRow | null {
    const r = this.db.prepare("select * from sessions where hash = ? and expires_at > ?").get(hash, now) as Row | undefined;
    return r ? { userId: String(r.user_id), via: String(r.via), createdAt: Number(r.created_at), expiresAt: Number(r.expires_at) } : null;
  }

  dropSession(hash: string): void {
    this.db.prepare("delete from sessions where hash = ?").run(hash);
  }

  /** Housekeeping: forget sessions that have run out. */
  sweep(now: number): void {
    this.db.prepare("delete from sessions where expires_at <= ?").run(now);
  }
}
