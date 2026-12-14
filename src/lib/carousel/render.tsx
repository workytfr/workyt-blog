import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import sharp, { type OverlayOptions } from "sharp";
import { slidesOf, type CarouselData } from "./data";
import { CARD_PHOTO_H, CARD_W, INK, ORANGE, PAPER, PHOTO_H, SUN, H, Slide, W, foxUrl, type SlideCtx } from "./slides";

/**
 * Images du carrousel (les diapositives elles-mêmes sont dans ./slides).
 * Le fond (papier, dégradés, lignes, photo en transparence), les recadrages
 * et le grain sont faits avec sharp ; le texte par next/og.
 */

const PUBLIC = path.join(process.cwd(), "public");

type Fonts = NonNullable<NonNullable<ConstructorParameters<typeof ImageResponse>[1]>["fonts"]>;
type Assets = { fonts: Fonts; fox: string; grain: Buffer };
let assets: Promise<Assets> | null = null;

const dataUrl = (buf: Buffer, mime: string) => `data:${mime};base64,${buf.toString("base64")}`;

function loadAssets(): Promise<Assets> {
    assets ??= (async () => {
        const font = (f: string) => readFile(path.join(PUBLIC, "og", f));
        const [display, displayBold, body, bodySemi, bodyBold, fox] = await Promise.all([
            font("FunnelDisplay-SemiBold.ttf"),
            font("FunnelDisplay-Bold.ttf"),
            font("Montserrat-Medium.ttf"),
            font("Montserrat-SemiBold.ttf"),
            font("Montserrat-Bold.ttf"),
            readFile(path.join(PUBLIC, "renard-trait.svg"), "utf8"),
        ]);
        // Grain : bruit gris très léger, posé en mosaïque sur chaque diapositive
        const size = 256;
        const raw = Buffer.alloc(size * size * 4);
        for (let i = 0; i < size * size; i++) {
            const v = Math.floor(Math.random() * 255);
            raw[i * 4] = raw[i * 4 + 1] = raw[i * 4 + 2] = v;
            raw[i * 4 + 3] = 22;
        }
        const grain = await sharp(raw, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer();
        return {
            fonts: [
                { name: "Funnel Display", data: display, weight: 600 as const, style: "normal" as const },
                { name: "Funnel Display", data: displayBold, weight: 700 as const, style: "normal" as const },
                { name: "Montserrat", data: body, weight: 500 as const, style: "normal" as const },
                { name: "Montserrat", data: bodySemi, weight: 600 as const, style: "normal" as const },
                { name: "Montserrat", data: bodyBold, weight: 700 as const, style: "normal" as const },
            ],
            fox,
            grain,
        };
    })().catch((e) => {
        assets = null;
        throw e;
    });
    return assets;
}

/** Image source (photo de l'article, avatar), lue en local ou téléchargée */
async function fetchImage(src: string | null, origin: string): Promise<Buffer | null> {
    if (!src) return null;
    try {
        if (src.startsWith("/") && !src.startsWith("/api/")) return await readFile(path.join(PUBLIC, decodeURIComponent(src.split("?")[0])));
        const url = src.startsWith("/") ? `${origin}${src}` : src;
        const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "WorkytBlog/1.0 (+https://blog.workyt.fr)" } });
        if (!res.ok) return null;
        // Remise à l'endroit (photos de téléphone) et en PNG lisible par sharp ensuite
        return await sharp(Buffer.from(await res.arrayBuffer()), { density: 300 }).rotate().png().toBuffer();
    } catch {
        return null;
    }
}

/**
 * Recadrage « cover » au cadrage choisi (focus en %), exactement comme
 * object-fit: cover + object-position dans le studio : l'image téléchargée
 * est celle qu'on a vue à l'écran.
 */
async function crop(buf: Buffer | null, width: number, height: number, focus = { x: 50, y: 50 }): Promise<Buffer | null> {
    if (!buf) return null;
    try {
        const meta = await sharp(buf).metadata();
        const mw = meta.width ?? width, mh = meta.height ?? height;
        const scale = Math.max(width / mw, height / mh);
        const rw = Math.max(width, Math.round(mw * scale)), rh = Math.max(height, Math.round(mh * scale));
        const left = Math.round(((rw - width) * focus.x) / 100), top = Math.round(((rh - height) * focus.y) / 100);
        return await sharp(buf).resize(rw, rh).extract({ left, top, width, height }).png().toBuffer();
    } catch {
        return null;
    }
}

/** Fond d'une diapositive claire : papier + dégradés doux à la couleur de la rubrique (+ lignes de cahier) */
function paperBackground(color: string, lined: boolean): Promise<Buffer> {
    const lines = lined ? Array.from({ length: Math.floor(H / 84) }, (_, i) => `<rect x="0" y="${(i + 1) * 84}" width="${W}" height="2" fill="rgba(110,193,228,0.22)"/>`).join("") : "";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs>
            <radialGradient id="a" cx="100%" cy="0%" r="70%"><stop offset="0" stop-color="${color}" stop-opacity="0.17"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
            <radialGradient id="b" cx="0%" cy="100%" r="60%"><stop offset="0" stop-color="${color}" stop-opacity="0.11"/><stop offset="0.55" stop-color="${SUN}" stop-opacity="0.06"/><stop offset="1" stop-color="${SUN}" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100%" height="100%" fill="${PAPER}"/>${lines}
        <rect width="100%" height="100%" fill="url(#a)"/><rect width="100%" height="100%" fill="url(#b)"/>
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Fond de la dernière page : encre, photo de l'article en transparence, lueur à la couleur de la rubrique */
async function darkBackground(color: string, photo: Buffer | null): Promise<Buffer> {
    const glow = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs>
            <linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${INK}" stop-opacity="0.6"/><stop offset="0.45" stop-color="${INK}" stop-opacity="0.15"/><stop offset="1" stop-color="${INK}" stop-opacity="0.88"/></linearGradient>
            <radialGradient id="g" cx="100%" cy="100%" r="80%"><stop offset="0" stop-color="${color}" stop-opacity="0.45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#v)"/><rect width="100%" height="100%" fill="url(#g)"/>
    </svg>`;
    const layers: OverlayOptions[] = [];
    if (photo) layers.push({ input: await sharp(photo).modulate({ saturation: 0.7 }).removeAlpha().ensureAlpha(0.3).png().toBuffer() });
    layers.push({ input: Buffer.from(glow) });
    return sharp({ create: { width: W, height: H, channels: 4, background: INK } }).composite(layers).png().toBuffer();
}

/** Toutes les diapositives (ou une seule), en PNG */
export async function renderCarousel(d: CarouselData, opts: { origin: string; only?: number }): Promise<Buffer[]> {
    const a = await loadAssets();
    const color = d.category?.color || ORANGE;
    const focus = d.look.focus;
    const [source, authorPic, correctorPic, light, lined] = await Promise.all([
        fetchImage(d.image, opts.origin),
        fetchImage(d.author?.avatar ?? null, opts.origin),
        fetchImage(d.corrector?.avatar ?? null, opts.origin),
        paperBackground(color, false),
        paperBackground(color, true),
    ]);
    const [photo, photoFull, card, avatar, corrAvatar] = await Promise.all([
        crop(source, W, PHOTO_H, focus),
        crop(source, W, H, focus),
        crop(source, CARD_W, CARD_PHOTO_H, focus),
        crop(authorPic, 160, 160),
        crop(correctorPic, 160, 160),
    ]);
    const png = (b: Buffer | null) => (b ? dataUrl(b, "image/png") : null);
    const slides = slidesOf(d);
    const ctx: Omit<SlideCtx, "index"> = {
        d,
        total: slides.length,
        color,
        photo: png(photo),
        photoFull: png(photoFull),
        card: png(card),
        avatar: png(avatar),
        corrAvatar: png(corrAvatar),
        fox: foxUrl(a.fox, INK),
        foxLight: foxUrl(a.fox, PAPER),
    };

    const out: Buffer[] = [];
    let dark: Buffer | null = null;
    for (let i = 0; i < slides.length; i++) {
        if (opts.only !== undefined && opts.only !== i) continue;
        const s = slides[i];
        const onInk = s.kind === "end" || (s.kind === "cover" && d.look.cover === "photo-full" && !!photoFull);
        const bg = s.kind === "end" ? (dark ??= await darkBackground(color, photoFull)) : onInk ? await sharp({ create: { width: W, height: H, channels: 4, background: INK } }).png().toBuffer() : s.kind === "intro" ? lined : light;
        const layer = Buffer.from(await new ImageResponse(<Slide s={s} c={{ ...ctx, index: i }} />, { width: W, height: H, fonts: a.fonts }).arrayBuffer());
        out.push(
            await sharp(bg)
                .composite([{ input: layer }, { input: a.grain, tile: true, blend: onInk ? "screen" : "multiply" }])
                .png()
                .toBuffer()
        );
    }
    return out;
}
