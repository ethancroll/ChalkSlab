import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import interLicense from "../client/fonts/Inter-LICENSE.txt";
import app from "../client/index.html";
import { api } from "./api";
import { openStore } from "./store";

const filename = Bun.env.CHALKSLAB_DB ?? "data/chalkslab.sqlite";
mkdirSync(dirname(filename), { recursive: true });
const store = openStore(filename);

const server = Bun.serve({
  hostname: Bun.env.CHALKSLAB_HOST ?? "127.0.0.1",
  port: Number(Bun.env.PORT ?? 3000),
  development: Bun.argv.includes("--dev") ? { hmr: false } : false,
  routes: {
    "/": app,
    "/boards/:id": app,
    "/licenses/inter.txt": new Response(interLicense),
    ...api(store),
  },
  fetch: () => new Response("Not found", { status: 404 }),
});

console.log(`ChalkSlab is running at ${server.url}`);
