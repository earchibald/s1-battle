import "dotenv/config";
import { createApp } from "./app";
import { discord } from "./discord/index";

const PORT = Number(process.env.PORT ?? 8787);
const d = discord();
const { app, ctx } = createApp(d.options);

app.listen(PORT, () => {
  const on = Object.entries(d.status).filter(([, v]) => v).map(([k]) => k);
  console.log(`[server] http://localhost:${PORT}  api=/api/v1  docs=/api/docs/  discord=${on.length ? on.join(",") : "off"}`);
  d.start(ctx);
});
