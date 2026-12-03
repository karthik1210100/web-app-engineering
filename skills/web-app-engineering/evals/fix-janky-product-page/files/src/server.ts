import index from "../web/index.html";
import { apiRoutes } from "./routes";

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  development: process.env.NODE_ENV !== "production",
  routes: {
    "/": index,
    ...apiRoutes(),
  },
});

console.log(`Shop running at ${server.url}`);
