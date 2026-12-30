import http from "node:http";
import { readFile } from "node:fs/promises";
import handler from "../api/talk.js";
const port = Number(process.env.PORT || 3100);
const types = {
  mjs: "text/javascript",
  json: "application/json",
  wasm: "application/wasm",
  txt: "text/plain",
  md: "text/plain",
  webp: "image/webp",
  html: "text/html; charset=utf-8",
  css: "text/css",
  js: "text/javascript",
  mp3: "audio/mpeg",
  svg: "image/svg+xml",
};
http
  .createServer(async (req, res) => {
    const allowed = ["127.0.0.1:" + port, "localhost:" + port];
    if (
      !allowed.includes(req.headers.host) ||
      (req.headers.origin && req.headers.origin !== "http://" + req.headers.host)
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      const path = req.url.split("?")[0];
      if (path === "/api/talk") {
        let size = 0;
        const parts = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 3300000) {
            res.writeHead(413).end();
            return;
          }
          parts.push(chunk);
        }
        if (size) req.body = JSON.parse(Buffer.concat(parts).toString());
        req.koharuLocal = true;
        await handler(req, res);
        return;
      }
      const file = path === "/" ? "index.html" : path.slice(1);
      if (
        !/^[\w-]+\.(html|css|js|mp3|webp|svg|txt)$/.test(file) &&
        !/^nina-v3\/[\w-]+(?:\.[\w-]+)*$/.test(file)
      )
        throw Error();
      const bytes = await readFile(new URL("../public/" + file, import.meta.url));
      res.writeHead(200, {
        "Content-Type": types[file.split(".").at(-1)] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-cache",
      });
      res.end(bytes);
    } catch {
      res.writeHead(404).end("Tidak ditemukan");
    }
  })
  .listen(port, "127.0.0.1", () => console.log("Koharu • http://127.0.0.1:" + port));
