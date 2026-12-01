// Dev tool: serve ./dist on a random free port and print the URL.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createStaticServer } from "./serve-util.mjs";

const root = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const server = createStaticServer(root);

server.listen(0, "127.0.0.1", () => {
  const port = server.address().port;
  console.log(`http://127.0.0.1:${port}/`);
});
