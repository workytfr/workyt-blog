import mongoose from "mongoose";
import sharp from "sharp";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { can } from "@/lib/roles";
import { currentActor, errorResponse, unauthorized } from "@/lib/session";
import { sanitizeCarousel, slidesOf } from "@/lib/carousel/data";
import { carouselDraft, withArticleMedia } from "@/lib/carousel/draft";
import { renderCarousel } from "@/lib/carousel/render";
import { bufferChannels, bufferConfigured, bufferCreatePost, bufferUpload, type BufferMode } from "@/lib/buffer";
import Post from "@/models/Post";

export const runtime = "nodejs";
export const maxDuration = 120;

const forbidden = () => NextResponse.json({ success: false, error: "Réservé au Rédacteur en chef et aux Admins." }, { status: 403 });

/** GET /api/posts/<id>/carousel/buffer/ — Buffer est-il relié, et sur quels comptes */
export async function GET() {
    const actor = await currentActor();
    if (!actor) return unauthorized();
    if (!can(actor.role, "social.export")) return forbidden();
    if (!bufferConfigured()) return NextResponse.json({ success: true, data: { configured: false, channels: [] } });
    try {
        return NextResponse.json({ success: true, data: { configured: true, channels: await bufferChannels() } });
    } catch (error) {
        return errorResponse(error);
    }
}

const SLIDE_ALT: Record<string, string> = { cover: "Couverture", intro: "L'essentiel", points: "À retenir", end: "La suite sur le blog" };

/**
 * POST — envoie le carrousel à Buffer, une publication par compte choisi.
 * Corps : { data, posts: [{ channelId, text }], mode: "draft" | "queue" | "schedule", dueAt? }.
 * Par défaut en brouillon : rien ne part sans relecture dans Buffer.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const actor = await currentActor();
    if (!actor) return unauthorized();
    if (!can(actor.role, "social.export")) return forbidden();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ success: false, error: "Article introuvable." }, { status: 404 });
    try {
        const body = (await req.json().catch(() => ({}))) as { data?: unknown; posts?: { channelId?: unknown; text?: unknown }[]; mode?: unknown; dueAt?: unknown };
        const mode: BufferMode = body.mode === "queue" || body.mode === "schedule" ? body.mode : "draft";
        let dueAt: string | undefined;
        if (mode === "schedule") {
            const at = typeof body.dueAt === "string" ? new Date(body.dueAt) : null;
            if (!at || Number.isNaN(at.getTime()) || at.getTime() < Date.now() + 5 * 60_000) return NextResponse.json({ success: false, error: "Choisis une date à venir (au moins dans 5 minutes)." }, { status: 400 });
            dueAt = at.toISOString();
        }
        const channels = await bufferChannels();
        const wanted = (Array.isArray(body.posts) ? body.posts : [])
            .map((p) => ({ channel: channels.find((c) => c.id === p.channelId), text: typeof p.text === "string" ? p.text.slice(0, 2200) : "" }))
            .filter((p): p is { channel: (typeof channels)[number]; text: string } => !!p.channel);
        if (!wanted.length) return NextResponse.json({ success: false, error: "Choisis au moins un compte." }, { status: 400 });

        await connectDB();
        const post = await Post.findById(id).lean();
        if (!post) return NextResponse.json({ success: false, error: "Article introuvable." }, { status: 404 });
        const edited = sanitizeCarousel(body.data);
        if (!edited) return NextResponse.json({ success: false, error: "Il faut au moins un titre." }, { status: 400 });
        const data = withArticleMedia(await carouselDraft(post), edited);

        // Diapositives en JPEG (plus légères, et le format attendu par Instagram)
        const pngs = await renderCarousel(data, { origin: new URL(req.url).origin });
        const jpegs = await Promise.all(pngs.map((p) => sharp(p).flatten({ background: "#fdfaf4" }).jpeg({ quality: 90, mozjpeg: true }).toBuffer()));
        const kinds = slidesOf(data);
        const altName = (k: (typeof kinds)[number]) => (k.kind === "free" ? data.free.find((f) => f.id === k.id)?.kicker.replace(/\*\*|==/g, "").trim() || "Diapositive" : SLIDE_ALT[k.kind]);
        const alt = kinds.map((k, i) => `${altName(k)} (${i + 1}/${kinds.length}) — ${data.title.replace(/\*\*|==/g, "")}`.slice(0, 1000));
        const name = post.slug.slice(0, 60);

        const sent: { channelId: string; service: string; postId: string }[] = [];
        for (const w of wanted) {
            // Un jeu d'images par publication : un asset Buffer appartient à une seule publication
            const assetIds: string[] = [];
            for (let i = 0; i < jpegs.length; i++) assetIds.push(await bufferUpload(jpegs[i], `${name}-${String(i + 1).padStart(2, "0")}.jpg`));
            const created = await bufferCreatePost({ channel: w.channel, text: w.text, assetIds, mode, dueAt, altText: alt });
            sent.push({ channelId: w.channel.id, service: w.channel.service, postId: created.id });
        }
        return NextResponse.json({ success: true, data: { mode, dueAt: dueAt ?? null, sent } });
    } catch (error) {
        return errorResponse(error);
    }
}
