// Ask a listening model a question about an audio or video file.
//   node promo/dev/listen.mjs <file> "question" [model]
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ask, upload, removeUpload } from "../lib/gemini.mjs";

const [file, question, model = "gemini-3.8-flash"] = process.argv.slice(2);
const mime = { ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".png": "image/png" }[path.extname(file).toLowerCase()];
if (!mime) throw new Error("unknown media type: " + file);
if (statSync(file).size < 15e6) console.log(await ask(question, { media: [{ mimeType: mime, data: readFileSync(file) }], model }));
else {
  const up = await upload(file, mime);
  try {
    console.log(await ask(question, { media: [up], model }));
  } finally {
    await removeUpload(up.name);
  }
}
