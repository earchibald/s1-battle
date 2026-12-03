// Describes the shape of the configured keys without printing them (length, prefix class, stray characters).
import { loadEnv } from "../lib/env.mjs";

const env = loadEnv();
for (const name of ["ELEVENLABS_API_KEY", "GEMINI_API_KEY", "TYPESAFE_API_KEY"]) {
  const v = env[name];
  if (v === undefined) {
    console.log(name, "missing");
    continue;
  }
  console.log(name, {
    length: v.length,
    prefix: v.slice(0, 3).replace(/[A-Za-z0-9]/g, (c) => (/[0-9]/.test(c) ? "9" : /[a-z]/.test(c) ? "a" : "A")),
    startsWithSk: v.startsWith("sk_"),
    hasWhitespace: /\s/.test(v),
    hasQuote: /["']/.test(v),
    hasHash: v.includes("#"),
    nonAlnumChars: [...new Set(v.replace(/[A-Za-z0-9]/g, ""))].join(""),
  });
}
