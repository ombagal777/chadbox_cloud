const { createServer } = require("./server");
const { buildConfig } = require("./config");

async function start() {
  const config = buildConfig();
  const server = createServer({ config });
  await server.listen({ port: config.port, host: "0.0.0.0" });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
