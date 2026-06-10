import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Dev-only emulation of the ooda secret-injecting proxy.
 *
 * In production, a published ooda site's `/__ooda/proxy/openai/*` requests are
 * handled by ooda's backend, which injects the stored PROXY_OPENAI_KEY. This
 * plugin mounts the SAME path locally and forwards to OpenAI using
 * OPENAI_API_KEY from your `.env` — so the app code (src/App.tsx) is identical
 * in dev and in production. It only runs under `vite dev`; it is never part of
 * the static `vite build` output.
 */
function oodaProxyDev(apiKey: string): Plugin {
  const UPSTREAM = "https://api.openai.com";
  return {
    name: "ooda-proxy-dev",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__ooda/proxy/openai", async (req, res) => {
        if (!apiKey) {
          res.statusCode = 400;
          res.end("Set OPENAI_API_KEY in .env to use the chat proxy locally.");
          return;
        }
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const body = Buffer.concat(chunks);
        const method = req.method ?? "GET";
        const hasBody = method !== "GET" && method !== "HEAD";

        const upstream = await fetch(UPSTREAM + (req.url ?? ""), {
          method,
          headers: {
            "Content-Type": (req.headers["content-type"] as string) || "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: hasBody ? body : undefined,
        });

        res.statusCode = upstream.status;
        upstream.headers.forEach((v, k) => {
          if (!["content-encoding", "content-length", "transfer-encoding"].includes(k.toLowerCase())) {
            res.setHeader(k, v);
          }
        });
        const reader = upstream.body?.getReader();
        if (!reader) return void res.end();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(Buffer.from(value));
        }
        res.end();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // loadEnv with an empty prefix reads ALL keys from .env (incl. OPENAI_API_KEY),
  // not just VITE_*. process.env wins so `OPENAI_API_KEY=sk-… npm run dev` works.
  const env = loadEnv(mode, process.cwd(), "");
  const apiKey = process.env.OPENAI_API_KEY || env.OPENAI_API_KEY || "";
  return {
    plugins: [react(), tailwindcss(), oodaProxyDev(apiKey)],
    server: {
      host: "0.0.0.0",
      port: 8080,
      allowedHosts: true,
      hmr: {
        protocol: "wss",
        clientPort: 443,
      },
    },
  };
});
