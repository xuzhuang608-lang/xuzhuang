import { loadConfig } from "./config.js";
import { buildServer } from "./server.js";

const config = loadConfig();
const server = buildServer(config);

try {
  await server.listen({
    host: config.API_HOST,
    port: config.API_PORT,
  });
} catch (error) {
  server.log.error(error);
  process.exit(1);
}
