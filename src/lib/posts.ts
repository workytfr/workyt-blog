import "server-only";
import mongoose from "mongoose";
import type { JSONContent } from "@tiptap/core";
import { connectDB } from "./db";
import { revalidatePath } from "next/cache";
import { PONDA, cleanPonda } from "./ponda";
import { pingIndexNow } from "./indexnow";
import { absoluteUrl } from "./site";
import { slugFollowsTitle, slugify } from "./slug";
import { can, type Role } from "./roles";
import { documentImages, documentText, documentToHtml, withSafeUrls } from "@/editor/html";
import { readingMinutes } from "./render";
import { invalidateRedirects, normalizePath } from "./redirects";
import Post from "@/models/Post";
import Author from "@/models/Author";
import Member from "@/models/Member";
import Tag from "@/models/Tag";
import Category from "@/models/Category";
import Media from "@/models/Media";
import Redirect from "@/models/Redirect";
import Revision from "@/models/Revision";
import { needsSession, sessionLabel } from "./revisionRules";
import { saveRevision } from "./revisions";
import { documentSuggestions, withoutSuggestions } from "@/editor/marks";
import { editMode, type EditMode, type WorkflowContext } from "./workflow";
import { lockedByOther } from "./lockRule";
import { moduleIssues, sanitizeModules } from "./modules/sanitize";
import { MODULE_TYPES, emptyModule, type ArticleModule, type ModuleType } from "./modules/types";
import Notification from "@/models/Notification";
import { seoReportFor } from "./seo/server";
export { LOCK_TTL_MS, lockedByOther } from "./lockRule";

/**
 * Rédaction d'un article : brouillon, enregistrement automatique, adresse
 * unique. Le circuit (soumission, correction, approbation, publication) est
 * dans lib/review.ts ; qui peut modifier quoi, dans lib/workflow.ts.
 */

export interface Actor {
    memberId: string;
    role: Role;
    name: string;
}

export { slugify };

/** Adresses réservées par les pages du blog : un article ne peut pas les prendre */
const RESERVED = new Set(["category", "tag", "author", "page", "feed", "search", "connexion", "dashboard", "api", "wp-json", "wp-admin", "sitemaps"]);

export async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
    const root = RESERVED.has(base) ? `${base}-article` : base;
    let candidate = root;
    // Ses propres anciennes adresses (redirigées vers lui) restent à lui : revenir à « a » après « a → b » ne donne pas « a-2 »
    const own = excludeId ? (await Post.findById(excludeId).select("slug").lean())?.slug : undefined;
    for (let i = 2; i < 200; i++) {
        // Une adresse redirigée (ancien article renommé) est prise aussi : le proxy redirige avant d'afficher la page
        const taken =
            (await Post.exists({ slug: candidate, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })) ||
            (await Redirect.exists({ from: normalizePath(`/${candidate}/`), ...(own ? { to: { $ne: `/${own}/` } } : {}) }));
        if (!taken) return candidate;
        candidate = `${root}-${i}`;
    }
    return `${root}-${Date.now()}`;
}

/** Profil d'auteur public d'un membre (créé à son premier article) */
export async function ensureAuthor(memberId: string): Promise<mongoose.Types.ObjectId> {
    await connectDB();
    const member = await Member.findById(memberId);
    if (!member) throw new Error("Membre introuvable");
    // Profil d'auteur existant (et toujours présent : il a pu être supprimé)
    if (member.author && (await Author.exists({ _id: member.author }))) return member.author as mongoose.Types.ObjectId;
    const slug = await (async () => {
        const base = slugify(member.username);
        for (let i = 1; i < 100; i++) {
            const s = i === 1 ? base : `${base}-${i}`;
            if (!(await Author.exists({ slug: s }))) return s;
        }
        return `${base}-${Date.now()}`;
    })();
    const author = await Author.create({ slug, name: member.username, avatarUrl: member.avatarUrl, member: member._id, workytId: member.workytId });
    member.author = author._id;
    await member.save();
    return author._id;
}

type PostForContext = { authors: unknown[]; status: string; corrector?: { member?: unknown } | null; pendingSuggestions?: number | null };

/** La personne face à l'article : auteur ? correcteur qui l'a pris ? */
export async function actorContext(actor: Actor, post: PostForContext): Promise<WorkflowContext> {
    const member = await Member.findById(actor.memberId).select("author").lean();
    return {
        status: post.status as WorkflowContext["status"],
        role: actor.role,
        // Les auteurs peuvent arriver peuplés (documents) ou en identifiants
        isAuthor: !!member?.author && post.authors.map((a) => String((a as { _id?: unknown })?._id ?? a)).includes(String(member.author)),
        isCorrector: !!post.corrector?.member && String(post.corrector.member) === actor.memberId,
        pendingSuggestions: post.pendingSuggestions ?? 0,
    };
}

export async function editModeFor(actor: Actor, post: PostForContext): Promise<EditMode> {
    if (!can(actor.role, "post.create") && !can(actor.role, "post.correct")) return "read";
    return editMode(await actorContext(actor, post));
}

export async function canEditPost(actor: Actor, post: PostForContext): Promise<boolean> {
    return (await editModeFor(actor, post)) !== "read";
}

/**
 * Nouveau brouillon, vide ou « à partir d'un modèle » (§ 8.1) : le module du
 * modèle (recette, avis lecture…) est déjà ajouté et placé dans le texte.
 */
export async function createDraft(actor: Actor, template?: string): Promise<string> {
    if (!can(actor.role, "post.create")) throw new PostError("Réservé à la rédaction.", 403);
    await connectDB();
    const authorId = await ensureAuthor(actor.memberId);
    const mod = template && (MODULE_TYPES as readonly string[]).includes(template) && template !== "guestFavorite" ? emptyModule(template as ModuleType) : null;
    const post = await Post.create({
        title: "Sans titre",
        slug: await uniqueSlug(`brouillon-${Date.now().toString(36)}`),
        status: "draft",
        authors: [authorId],
        ...(mod
            ? {
                  modules: [mod],
                  contentJson: { type: "doc", content: [{ type: "paragraph" }, ...(mod.type === "sources" ? [] : [{ type: "moduleEmbed", attrs: { moduleId: mod.id } }]), { type: "paragraph" }] },
              }
            : {}),
    });
    return String(post._id);
}

export interface SaveInput {
    title?: string;
    slug?: string;
    excerpt?: string;
    contentJson?: JSONContent;
    categories?: string[];
    primaryCategory?: string | null;
    tags?: string[];
    featuredMediaId?: string | null;
    /** Texte alternatif de l'image à la une, modifiable dans l'éditeur */
    featuredAlt?: string;
    seo?: { title?: string; description?: string; focusKeywords?: string[]; noindex?: boolean };
    modules?: unknown;
    isPillar?: boolean;
    /** Fiche d'épisode Ponda Podcast (saison, numéro, intervenants, live) */
    ponda?: unknown;
    /** Fautes ignorées dans le correcteur de langue (« règle|passage ») */
    languageIgnores?: string[];
}

/** Identifiant MongoDB valide (paramètre d'URL, champ envoyé) */
export const isId = (v: unknown): v is string => typeof v === "string" && mongoose.isValidObjectId(v);

/**
 * Pages publiques d'un article à régénérer : l'article (et ses anciennes
 * adresses), l'accueil, ses rubriques, étiquettes et auteurs, pages suivantes comprises.
 */
export async function revalidatePostPages(post: { slug: string; categories?: unknown[]; tags?: unknown[]; authors?: unknown[]; contributors?: unknown[] }, oldSlugs: string[] = []) {
    const [cats, tags, authors] = await Promise.all([
        Category.find({ _id: { $in: post.categories ?? [] } }).select("slug").lean(),
        Tag.find({ _id: { $in: post.tags ?? [] } }).select("slug").lean(),
        Author.find({ _id: { $in: [...(post.authors ?? []), ...(post.contributors ?? [])] } }).select("slug").lean(),
    ]);
    const paths = [
        ...[post.slug, ...oldSlugs].map((s) => `/${s}`),
        "/",
        ...cats.map((c) => (c.slug === PONDA.slug ? "/ponda-podcast" : `/category/${c.slug}`)),
        ...tags.map((t) => `/tag/${t.slug}`),
        ...authors.map((a) => `/author/${a.slug}`),
    ];
    try {
        for (const p of new Set(paths)) revalidatePath(p);
        // Pages 2, 3… des listes : l'article y décale tout le monde (motifs de route, d'où « page »)
        for (const pattern of ["/(public)/page/[n]", "/(public)/category/[slug]/page/[n]", "/(public)/tag/[slug]/page/[n]", "/(public)/author/[slug]/page/[n]", "/(public)/ponda-podcast/page/[n]"]) revalidatePath(pattern, "page");
    } catch {
        /* hors requête (tests, scripts) */
    }
    // Bing, Yandex, Seznam… apprennent tout de suite que ces pages ont changé
    pingIndexNow([...new Set(paths)].map((p) => absoluteUrl(p)));
}

/**
 * L'article est ou a été en ligne : son adresse a pu être partagée. Un article
 * planifié a déjà une date de publication, à venir : elle ne suffit pas (le
 * journal garde la trace d'une première mise en ligne avant replanification).
 */
function wasOnline(post: { status: string; publishedAt?: Date | null; workflow: { from?: string | null; to?: string | null }[] }): boolean {
    return post.status === "published" || (!!post.publishedAt && post.publishedAt <= new Date()) || post.workflow.some((w) => w.from === "published" || w.to === "published");
}

/** Article mis en ligne : une redirection restée sur son adresse le cacherait, on la retire */
export async function freeAddress(slug: string) {
    try {
        const { deletedCount } = await Redirect.deleteOne({ from: normalizePath(`/${slug}/`) });
        if (deletedCount) console.warn(`[redirections] /${slug}/ retirée : un article est en ligne à cette adresse`);
    } catch (e) {
        // L'article est déjà publié : la suite (pages à régénérer, notifications) doit se faire
        console.error(`[redirections] /${slug}/ n'a pas pu être retirée :`, e);
    }
    invalidateRedirects();
}

/**
 * Enregistre un article qui change d'adresse, puis redirige l'ancienne.
 * Dans cet ordre, un enregistrement refusé ne laisse pas de redirection vers
 * une adresse inexistante (l'article, pourtant en ligne, mènerait à une 404).
 */
async function saveWithNewAddress(oldSlug: string, newSlug: string, save: () => Promise<unknown>) {
    const from = normalizePath(`/${oldSlug}/`);
    const to = normalizePath(`/${newSlug}/`);
    // Retour à une ancienne adresse : sa redirection ferait une boucle, on la retire avant (et on la remet si l'enregistrement échoue)
    const removed = await Redirect.findOneAndDelete({ from: to }).lean();
    try {
        await save();
    } catch (error) {
        if (removed) await Redirect.create(removed).catch((e) => console.error("[redirections] remise en place impossible :", e));
        invalidateRedirects();
        throw error;
    }
    try {
        await Redirect.findOneAndUpdate({ from }, { to, status: 301, source: "slug-change" }, { upsert: true });
        // Pas de chaîne A → B → C : ce qui menait à l'ancienne adresse mène directement à la nouvelle
        await Redirect.updateMany({ to: from }, { $set: { to } });
    } catch (e) {
        // L'article est enregistré et accessible à sa nouvelle adresse : il ne manque que la redirection de l'ancienne
        console.error(`[redirections] ${from} → ${to} impossible :`, e);
    }
    invalidateRedirects();
}

/** Enregistre les champs envoyés (enregistrement automatique de l'éditeur) */
export async function savePost(id: string, rawInput: SaveInput, actor: Actor, opts: { skipSession?: boolean } = {}) {
    let input = rawInput;
    await connectDB();
    if (!isId(id)) throw new PostError("Article introuvable.", 404);
    const post = await Post.findById(id);
    if (!post) throw new PostError("Article introuvable.", 404);
    const mode = await editModeFor(actor, post);
    if (mode === "read") throw new PostError("Tu ne peux pas modifier cet article pour l'instant.", 403);
    if (lockedByOther(post, actor.memberId)) throw new PostError(`${post.lock?.name || "Quelqu'un"} est en train de modifier cet article.`, 409);
    // Le correcteur ne touche qu'au texte, en suggestions
    // (et peut ignorer une fausse alerte du correcteur de langue)
    if (mode === "suggest") input = { contentJson: input.contentJson, languageIgnores: input.languageIgnores };

    // Une version par séance d'édition : l'état d'avant, dès qu'une autre personne s'y met, après une étape ou après 30 min
    if (!opts.skipSession && (input.contentJson || typeof input.title === "string") && post.contentJson) {
        const last = await Revision.findOne({ post: post._id }).sort({ createdAt: -1 }).select("kind label member createdAt").lean();
        if (needsSession(last, actor.memberId)) await saveRevision(post, "session", sessionLabel(actor.name), actor);
    }

    // Adresse automatique (« brouillon-… » ou tirée du titre) : elle suit le titre tant que l'article n'a jamais été publié
    const autoSlug = !post.publishedAt && (post.slug.startsWith("brouillon-") || slugFollowsTitle(post.slug, post.title));
    const slugBefore = post.slug;
    const categoriesBefore = [...post.categories];
    const tagsBefore = [...post.tags];
    if (typeof input.title === "string") post.title = input.title.trim().slice(0, 200) || "Sans titre";
    if (autoSlug && typeof input.title === "string" && typeof input.slug !== "string" && post.title !== "Sans titre") {
        post.slug = await uniqueSlug(slugify(post.title), id);
    }

    // Adresse : libre tant que l'article n'est pas publié ; ensuite, un changement crée une redirection (à l'enregistrement, plus bas)
    let addressChanged = false;
    if (typeof input.slug === "string") {
        const wanted = slugify(input.slug || post.title);
        if (wanted !== post.slug) {
            post.slug = await uniqueSlug(wanted, id);
            addressChanged = post.slug !== slugBefore && wasOnline(post);
        }
    }

    if (typeof input.excerpt === "string") post.excerpt = input.excerpt.trim().slice(0, 400);

    if (input.contentJson && input.contentJson.type === "doc") {
        const doc = withSafeUrls(input.contentJson);
        post.contentJson = doc;
        // Le HTML public ne montre jamais les suggestions en cours ni les commentaires
        post.contentHtml = documentToHtml(withoutSuggestions(doc));
        post.readingMinutes = readingMinutes(post.contentHtml);
        post.hasAudio = /\bdata-vokyt="note_/.test(post.contentHtml);
        post.pendingSuggestions = documentSuggestions(doc).length;
    }

    if (Array.isArray(input.categories)) {
        const ids = input.categories.filter(isId);
        const existing = await Category.find({ _id: { $in: ids } }).select("_id").lean();
        post.categories = existing.map((c) => c._id);
    }
    if (input.primaryCategory === null) post.primaryCategory = undefined;
    else if (isId(input.primaryCategory) && post.categories.map(String).includes(input.primaryCategory)) {
        post.primaryCategory = new mongoose.Types.ObjectId(input.primaryCategory);
    }
    if (post.primaryCategory && !post.categories.map(String).includes(String(post.primaryCategory))) post.primaryCategory = undefined;

    if (Array.isArray(input.tags)) {
        const names = [...new Set(input.tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 20);
        const tagIds = [];
        for (const name of names) {
            const slug = slugify(name);
            const tag = await Tag.findOneAndUpdate({ slug }, { $setOnInsert: { slug, name } }, { upsert: true, new: true });
            tagIds.push(tag._id);
        }
        post.tags = tagIds;
    }

    if (input.featuredMediaId === null) post.featuredImage = undefined;
    else if (isId(input.featuredMediaId)) {
        const m = await Media.findById(input.featuredMediaId).lean();
        if (!m) throw new PostError("Image introuvable dans la médiathèque.", 400);
        post.featuredImage = {
            url: m.url,
            width: m.width ?? undefined,
            height: m.height ?? undefined,
            alt: m.alt,
            credit: { author: m.credit?.author || "", source: m.credit?.source || "", license: m.credit?.license || "", sourceUrl: m.credit?.sourceUrl || "" },
            rightsVerified: m.rightsVerified,
            rightsToCheck: m.rightsToCheck,
        };
    }
    if (typeof input.featuredAlt === "string" && post.featuredImage?.url) {
        post.featuredImage.alt = input.featuredAlt.trim().slice(0, 300);
        post.markModified("featuredImage");
    }

    if (input.modules !== undefined) await saveModules(post, input.modules, actor);

    if (input.seo) {
        post.set("seo.title", input.seo.title?.trim().slice(0, 120) || undefined);
        post.set("seo.description", input.seo.description?.trim().slice(0, 320) || undefined);
        post.set("seo.focusKeywords", (input.seo.focusKeywords || []).map((k) => String(k).trim()).filter(Boolean).slice(0, 5));
        post.set("seo.noindex", !!input.seo.noindex);
    }
    // Contenu pilier : l'assistant SEO propose des liens vers lui depuis les autres articles
    if (typeof input.isPillar === "boolean" && mode === "edit") post.isPillar = input.isPillar;
    // Fiche d'épisode Ponda Podcast : nettoyée (lib/ponda), champs vides retirés
    if (input.ponda !== undefined && mode === "edit") {
        const p = cleanPonda(input.ponda);
        post.set("ponda", {
            season: p.season ?? undefined,
            episode: p.episode ?? undefined,
            guests: p.guests.length ? p.guests : undefined,
            liveDate: p.liveDate ?? undefined,
            durationMin: p.durationMin ?? undefined,
        });
    }

    if (Array.isArray(input.languageIgnores)) {
        post.set("languageIgnores", [...new Set(input.languageIgnores.filter((k): k is string => typeof k === "string" && k.length <= 160))].slice(-500));
    }

    // Note SEO (§ 10.3) enregistrée avec l'article : filtre « score < 60 » du dashboard
    post.set("seo.score", (await seoReportFor(post)).score);

    if (post.status === "published") post.modifiedAt = new Date();
    if (post.lock?.member && String(post.lock.member) === actor.memberId) post.set("lock.at", new Date());
    // Le mode d'édition a été décidé sur ce statut : une étape du circuit passée entre-temps → 409
    post.$where = { status: post.status };
    if (addressChanged) await saveWithNewAddress(slugBefore, post.slug, () => post.save());
    else await post.save();
    // Article en ligne : sa page et les listes où il figure (rubriques ou étiquettes retirées comprises)
    if (post.status === "published") {
        await revalidatePostPages(
            { slug: post.slug, authors: post.authors, contributors: post.contributors, categories: [...categoriesBefore, ...post.categories], tags: [...tagsBefore, ...post.tags] },
            slugBefore !== post.slug ? [slugBefore] : []
        );
    }
    return { slug: post.slug, savedAt: new Date().toISOString(), readingMinutes: post.readingMinutes, pendingSuggestions: post.pendingSuggestions, seoScore: post.seo?.score ?? null, ...(input.modules !== undefined ? { modules: post.modules } : {}) };
}

/**
 * Modules envoyés par l'éditeur : nettoyés, invités vérifiés (un rédacteur
 * du blog, pas soi-même), et invitation envoyée au nouvel invité.
 */
async function saveModules(post: { _id: unknown; title: string; modules?: unknown; set: (path: string, v: unknown) => void }, raw: unknown, actor: Actor) {
    const previous = (post.modules ?? []) as ArticleModule[];
    const modules = sanitizeModules(raw, previous);
    const invited: { memberId: string; name: string }[] = [];
    for (const m of modules) {
        if (m.type !== "guestFavorite" || !m.data.guest) continue;
        const guest = await Member.findById(m.data.guest.memberId).select("username role").lean();
        if (!guest || guest.role === "lecteur" || String(guest._id) === actor.memberId) {
            throw new PostError("Le coup de cœur externe est signé par un autre membre de la rédaction.");
        }
        m.data.guest.name = guest.username;
        const before = previous.find((p) => p.id === m.id);
        const wasInvited = before?.type === "guestFavorite" && before.data.guest?.memberId === m.data.guest.memberId && before.data.status !== "draft";
        if (!wasInvited) invited.push(m.data.guest);
    }
    post.set("modules", modules);
    if (invited.length) {
        await Notification.insertMany(
            invited.map((g) => ({ to: g.memberId, type: "invitation", post: post._id, postTitle: post.title, text: `${actor.name} t'invite à écrire ton coup de cœur dans son article.`, by: actor.name }))
        );
    }
}

/** Ce qui manque pour soumettre ou publier un article (bloquant) */
export function publishChecklist(post: {
    title: string;
    contentJson?: unknown;
    contentHtml?: string;
    categories: unknown[];
    excerpt?: string;
    featuredImage?: { url?: string | null; alt?: string | null; credit?: { author?: string | null; source?: string | null; license?: string | null } | null } | null;
    modules?: unknown;
}): string[] {
    const issues: string[] = [];
    if (!post.title || post.title === "Sans titre") issues.push("Donne un titre à l'article.");
    if (!post.categories.length) issues.push("Choisis au moins une rubrique.");
    if (!post.featuredImage?.url) issues.push("Ajoute une image à la une.");
    else {
        if (!post.featuredImage.alt) issues.push("Décris l'image à la une (texte alternatif).");
        const c = post.featuredImage.credit;
        if (!c?.author || !c.source || !c.license) issues.push("Indique la source et la licence de l'image à la une.");
    }
    const doc = post.contentJson as JSONContent | undefined;
    if (doc && documentText(doc).length < 50) issues.push("L'article est encore trop court.");
    const missing = documentImages(doc).filter((i) => !i.hasCredit).length;
    if (missing) issues.push(`${missing} image${missing > 1 ? "s" : ""} du texte sans source ni licence.`);
    issues.push(...moduleIssues((post.modules ?? []) as ArticleModule[]).submit);
    return issues;
}

export class PostError extends Error {
    constructor(
        message: string,
        public status = 400,
        public issues: string[] = []
    ) {
        super(message);
    }
}
