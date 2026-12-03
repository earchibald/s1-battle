import "dotenv/config";
import { createApp } from "./app";
import { jevConfigured, jevModel } from "./jev";

const PORT = Number(process.env.PORT ?? 8787);
const { app } = createApp();

app.listen(PORT, () => {
  console.log(`[server] http://localhost:${PORT}  api=/api/v1  docs=/api/docs/  jev=${jevConfigured ? jevModel : "not configured"}`);
});
