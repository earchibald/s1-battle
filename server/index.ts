import "dotenv/config";
import { createApp } from "./app";
import { discord } from "./discord/index";
import { attachSockets } from "./sockets";

const PORT = Number(process.env.PORT ?? 8787);
const d = discord();
const { app, ctx } = createApp(d.options);

const server = app.listen(PORT, () => {
  const on = Object.entries(d.status).filter(([, v]) => v).map(([k]) => k);
  console.log(`[server] http://localhost:${PORT}  api=/api/v1  docs=/api/docs/  discord=${on.length ? on.join(",") : "off"}`);
  d.start(ctx);
});
/** The seat, watch and feed sockets (docs/api/asyncapi.yaml). The feed opens the house with the server. */
attachSockets(server, ctx);
