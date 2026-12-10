import path from "node:path";
import { ROOT } from "./chain.mjs";
import { openApplication } from "./application.mjs";
import { openAuth } from "./auth.mjs";
import { createApp } from "./http.mjs";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("PORT must be 1..65535");
const dataDir = path.resolve(process.env.TICKETSAFE_DATA_DIR ?? path.join(ROOT, ".local-data"));
console.log("Preparing TicketSafe and recovering saved local activity...");
const application = await openApplication({ dataDir });
let auth;
try { auth = await openAuth({ dataDir, adminEmail: process.env.TICKETSAFE_ADMIN_EMAIL,
  adminPassword: process.env.TICKETSAFE_ADMIN_PASSWORD }); }
catch (error) { await application.close(); throw error; }
if (auth.bootstrap) {
  console.log(`Administrator email: ${auth.bootstrap.email}`);
  console.log(process.env.TICKETSAFE_ADMIN_PASSWORD
    ? "Administrator password: the value supplied in TICKETSAFE_ADMIN_PASSWORD"
    : `Administrator password (shown once): ${auth.bootstrap.password}`);
}
const server = createApp(application.ctx, { application, auth });
let stopping = false;
async function close() {
  if (stopping) return;
  stopping = true;
  await new Promise(resolve => server.close(resolve));
  auth.close();
  await application.close();
}
server.on("error", async error => {
  console.error(error.code === "EADDRINUSE" ? `Port ${port} is busy. Set PORT to another port.` : "The local server could not start.");
  await close(); process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  console.log(`TicketSafe is ready: http://127.0.0.1:${port}\nLocal test assets only. Activity is saved on this computer. Ctrl+C stops the app.`);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => { void close().then(() => process.exit(0)); });
