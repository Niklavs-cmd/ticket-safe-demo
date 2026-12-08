import { createChain, deploy } from "./chain.mjs";
import { createApp } from "./http.mjs";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("PORT must be 1..65535");
console.log("Compiling TicketSafe and preparing an isolated local EVM...");
const chain = await createChain();
await deploy(chain);
const server = createApp(chain);
server.on("error", async (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} is busy. Set PORT to another port.`
      : error,
  );
  await chain.close();
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    `TicketSafe is ready: http://127.0.0.1:${port}\nLocal test assets only. Ctrl+C stops the demo. Restart resets all data.`,
  ),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(async () => {
      await chain.close();
      process.exit(0);
    }),
  );
