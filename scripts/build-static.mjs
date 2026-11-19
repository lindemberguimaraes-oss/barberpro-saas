// Gera o front estático para o Firebase Hosting em `out/` (multiplataforma, sem cross-env).
// API: URL fixa (NEXT_PUBLIC_API_BASE_URL) ou automática via arquivo público no Supabase Storage.
//
// O `output: "export"` do Next não aceita rotas de API nem middleware. Esses arquivos só
// rodam na VPS, então durante este build eles são movidos para `.static-build-stash/`
// e SEMPRE devolvidos ao lugar no final (inclusive se o build falhar).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

const STASH = ".static-build-stash";
const SERVER_ONLY = ["src/app/api", "src/middleware.ts"];

function readEnvFile(file) {
  if (!existsSync(file)) return {};
  return Object.fromEntries(
    readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#") && l.includes("="))
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"(.*)"$/, "$1")];
      })
  );
}

function stashPath(p) {
  return path.join(STASH, p);
}

function restoreServerFiles() {
  for (const p of SERVER_ONLY) {
    const stashed = stashPath(p);
    if (existsSync(stashed)) {
      if (existsSync(p)) {
        throw new Error(`[build:static] Conflito ao restaurar ${p}: existe em ${STASH} e no projeto. Resolva manualmente.`);
      }
      renameSync(stashed, p);
    }
  }
  rmSync(STASH, { recursive: true, force: true });
}

// Se um build anterior foi interrompido à força, devolve os arquivos antes de tudo.
restoreServerFiles();

const fileEnv = {
  ...readEnvFile(".env.local"),
  ...readEnvFile(".env.production"),
  ...readEnvFile(".env.production.local")
};
const pick = (key) => process.env[key] || fileEnv[key] || "";

// URL fixa da API (domínio próprio). Se vazia, o front lê a URL do túnel em tempo de execução
// no arquivo público que a VPS mantém atualizado no Supabase Storage.
const apiBase = pick("NEXT_PUBLIC_API_BASE_URL");
const supabaseUrl = pick("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
const apiConfigUrl =
  pick("NEXT_PUBLIC_API_CONFIG_URL") ||
  (supabaseUrl ? `${supabaseUrl}/storage/v1/object/public/barbershop-media/runtime/api.json` : "");

if (!apiBase && !apiConfigUrl) {
  console.error(
    "\n[build:static] Defina NEXT_PUBLIC_API_BASE_URL ou NEXT_PUBLIC_SUPABASE_URL (para a URL automática do túnel).\n"
  );
  process.exit(1);
}
const apiDescription = apiBase ? `fixa ${apiBase}` : `automática via ${apiConfigUrl}`;

rmSync("out", { recursive: true, force: true });

let status = 1;
try {
  for (const p of SERVER_ONLY) {
    if (existsSync(p)) {
      mkdirSync(path.dirname(stashPath(p)), { recursive: true });
      renameSync(p, stashPath(p));
    }
  }

  const result = spawnSync("npx", ["next", "build"], {
    stdio: "inherit",
    shell: true,
    env: {
      ...process.env,
      BUILD_TARGET: "static",
      NEXT_PUBLIC_API_BASE_URL: apiBase,
      NEXT_PUBLIC_API_CONFIG_URL: apiBase ? "" : apiConfigUrl
    }
  });
  status = result.status ?? 1;
} finally {
  restoreServerFiles();
}

if (status === 0) {
  console.log(`\n[build:static] OK → pasta out/ pronta para "firebase deploy --only hosting" (API: ${apiDescription})`);
}
process.exit(status);
