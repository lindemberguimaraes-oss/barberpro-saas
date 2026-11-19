import type { NextConfig } from "next";

/**
 * Dois alvos de build a partir do mesmo código:
 *
 * - padrão (VPS / Docker): `next build` → servidor Node "standalone" com as rotas /api,
 *   o middleware (CORS + proteção do /crm) e também as páginas.
 * - estático (Firebase Hosting): `npm run build:static` (BUILD_TARGET=static) → HTML/JS puro em `out/`.
 *   O script `scripts/build-static.mjs` deixa de fora `src/app/api` e `src/middleware.ts`
 *   (que só existem na VPS); as páginas chamam a API via NEXT_PUBLIC_API_BASE_URL.
 */
const isStaticExport = process.env.BUILD_TARGET === "static";

const nextConfig: NextConfig = isStaticExport
  ? {
      output: "export",
      distDir: "out", // no modo export, o distDir é a própria pasta publicada no Firebase
      images: { unoptimized: true }
    }
  : {
      output: "standalone",
      images: {
        remotePatterns: [
          { protocol: "https", hostname: "**" },
          { protocol: "http", hostname: "**" }
        ]
      }
    };

export default nextConfig;
