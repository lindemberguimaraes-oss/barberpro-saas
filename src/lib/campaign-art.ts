/**
 * Arte da campanha para o Instagram desenhada em <canvas> no navegador (sem serviço externo).
 * Story 1080x1920 e post 1080x1350, nas cores e com a logo da marca.
 */

export type ArtFormat = "story" | "post";

export const ART_SIZES: Record<ArtFormat, { width: number; height: number; label: string }> = {
  story: { width: 1080, height: 1920, label: "Story (1080×1920)" },
  post: { width: 1080, height: 1350, label: "Post (1080×1350)" }
};

export interface ArtInput {
  shopName: string;
  headline: string;
  code: string;
  discountPct: number;
  endsOn: string; // YYYY-MM-DD
  accent: string; // cor de destaque (ex.: #eabc81)
  background: string; // cor de fundo (ex.: #391f2a)
  logo?: HTMLImageElement | null;
  footer: string; // ex.: "Agende pelo link da bio"
}

const SERIF = '"Fraunces", Georgia, "Times New Roman", serif';
const SANS = '"Inter", Arial, Helvetica, sans-serif';

/** Carrega a logo permitindo exportar o canvas (o Storage público do Supabase manda CORS). */
export function loadArtImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) * (1 + amount));
  const g = clamp(((n >> 8) & 255) * (1 + amount));
  const b = clamp((n & 255) * (1 + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Desenha a arte no canvas informado (já redimensiona para o formato). */
export function drawCampaignArt(canvas: HTMLCanvasElement, format: ArtFormat, input: ArtInput) {
  const { width: W, height: H } = ART_SIZES[format];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const story = format === "story";
  const pad = 90;

  // Fundo: cor da marca com leve degradê e moldura fina na cor de destaque.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, shade(input.background, 0.25));
  grad.addColorStop(1, shade(input.background, -0.45));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = input.accent;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 4;
  ctx.strokeRect(40, 40, W - 80, H - 80);
  ctx.globalAlpha = 1;

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let y = story ? 170 : 110;

  // Logo (ou o nome da barbearia, se a logo não carregar).
  if (input.logo) {
    const maxW = story ? 420 : 260;
    const maxH = story ? 420 : 220;
    const ratio = Math.min(maxW / input.logo.width, maxH / input.logo.height);
    const lw = input.logo.width * ratio;
    const lh = input.logo.height * ratio;
    // "lighten": o fundo preto da logo some no fundo da arte e o dourado continua igual.
    ctx.globalCompositeOperation = "lighten";
    ctx.drawImage(input.logo, (W - lw) / 2, y, lw, lh);
    ctx.globalCompositeOperation = "source-over";
    y += lh + (story ? 90 : 50);
  } else {
    ctx.fillStyle = input.accent;
    ctx.font = `600 ${story ? 64 : 56}px ${SERIF}`;
    y += 60;
    ctx.fillText(input.shopName.toUpperCase(), W / 2, y);
    y += story ? 110 : 70;
  }

  // Chamada.
  ctx.fillStyle = "#ffffff";
  const headSize = story ? 92 : 70;
  ctx.font = `600 ${headSize}px ${SERIF}`;
  const lines = wrapLines(ctx, input.headline, W - pad * 2).slice(0, 4);
  for (const l of lines) {
    y += headSize * 1.12;
    ctx.fillText(l, W / 2, y);
  }
  y += story ? 110 : 70;

  // Desconto em destaque.
  if (input.discountPct > 0) {
    const pct = Number.isInteger(input.discountPct) ? String(input.discountPct) : input.discountPct.toFixed(1).replace(".", ",");
    ctx.fillStyle = input.accent;
    const big = story ? 250 : 170;
    ctx.font = `700 ${big}px ${SERIF}`;
    y += big * 0.78;
    ctx.fillText(`${pct}%`, W / 2, y);
    ctx.font = `600 ${story ? 54 : 46}px ${SANS}`;
    y += story ? 90 : 70;
    ctx.fillText("DE DESCONTO", W / 2, y);
  }

  // Cupom em "etiqueta" (y = linha de base do texto; a caixa começa 72% da altura acima).
  ctx.font = `700 ${story ? 64 : 56}px ${SANS}`;
  const label = `CUPOM ${input.code}`;
  const tw = ctx.measureText(label).width + 100;
  const th = story ? 120 : 104;
  y += th * 0.72 + (story ? 80 : 56);
  const tx = (W - tw) / 2;
  ctx.setLineDash([18, 12]);
  ctx.strokeStyle = input.accent;
  ctx.lineWidth = 5;
  ctx.strokeRect(tx, y - th * 0.72, tw, th);
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, W / 2, y + th * 0.08);
  y += th;

  // Validade.
  const [, m, d] = input.endsOn.split("-");
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.font = `500 ${story ? 44 : 38}px ${SANS}`;
  ctx.fillText(`Válido até ${d}/${m}`, W / 2, y + (story ? 40 : 20));

  // Rodapé: chamada para agendar.
  ctx.fillStyle = input.accent;
  ctx.fillRect(pad, H - (story ? 300 : 210), W - pad * 2, 4);
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 ${story ? 54 : 46}px ${SANS}`;
  ctx.fillText(input.footer, W / 2, H - (story ? 210 : 140));
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = `500 ${story ? 36 : 32}px ${SANS}`;
  ctx.fillText(input.shopName, W / 2, H - (story ? 145 : 90));
}
