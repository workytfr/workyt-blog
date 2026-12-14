import "server-only";
import mongoose from "mongoose";
import { connectDB } from "./db";
import { memoized } from "./content";
import { addDays, parisDay, parisMidnight } from "./parisTime";
import { AWARD_KINDS, AWARD_KIND_IDS, closedPeriods, periodRange, pickWinners, yearBasis, type AwardKindId, type AwardWin } from "./awardRules";
import Award from "@/models/Award";
import Category from "@/models/Category";
import Comment from "@/models/Comment";
import Member from "@/models/Member";
import Post from "@/models/Post";
import Reaction from "@/models/Reaction";
import ViewDay from "@/models/ViewDay";

/**
 * Prix du blog (palmarès). Les prix d'une période terminée sont calculés une
 * fois (tâche planifiée « awards », chaque nuit) puis figés dans Award.
 */

type Id = mongoose.Types.ObjectId;
type Scored = { post: Id; value: number };

/** Lectures par article entre deux jours de Paris (inclus) */
async function viewsBetween(from: string, to: string): Promise<Scored[]> {
    const rows = await ViewDay.aggregate<{ _id: Id; value: number }>([
        { $match: { day: { $gte: from, $lte: to } } },
        { $group: { _id: "$post", value: { $sum: "$views" } } },
        { $sort: { value: -1 } },
    ]);
    return rows.map((r) => ({ post: r._id, value: r.value }));
}

/** Commentaires publiés ou réactions par article entre deux jours de Paris (inclus) */
async function countBetween(metric: "comments" | "reactions", from: string, to: string): Promise<Scored[]> {
    const createdAt = { $gte: parisMidnight(from), $lt: parisMidnight(addDays(to, 1)) };
    const pipeline = [
        { $match: metric === "comments" ? { status: "published", createdAt } : { createdAt } },
        { $group: { _id: "$post", value: { $sum: 1 } } },
        { $sort: { value: -1 as const } },
        { $limit: 50 },
    ];
    const rows = metric === "comments" ? await Comment.aggregate<{ _id: Id; value: number }>(pipeline) : await Reaction.aggregate<{ _id: Id; value: number }>(pipeline);
    return rows.map((r) => ({ post: r._id, value: r.value }));
}

/**
 * Seul un article en ligne peut être primé : jamais un brouillon, ni un article
 * en correction (à corriger, en correction, à reprendre, à valider), planifié ou retiré.
 */
const AWARDABLE = () => ({ status: "published" as const, publishedAt: { $lte: new Date() } });

/** Articles en ligne parmi des candidats, avec leur date de publication et leurs rubriques */
async function onlinePosts(ids: Id[]) {
    const docs = await Post.find({ _id: { $in: ids }, ...AWARDABLE() })
        .select("_id publishedAt categories")
        .lean();
    return new Map(docs.map((d) => [String(d._id), d]));
}

/** Articles publiés une année donnée, classés sur leurs lectures totales (années d'avant le suivi par jour) */
async function publishedThatYear(year: string): Promise<Scored[]> {
    const docs = await Post.find({
        ...AWARDABLE(),
        publishedAt: { $gte: parisMidnight(`${year}-01-01`), $lt: parisMidnight(`${Number(year) + 1}-01-01`) },
    })
        .select("_id views")
        .sort({ views: -1 })
        .lean();
    return docs.map((d) => ({ post: d._id, value: d.views || 0 }));
}

/** Rubrique de premier niveau de chaque rubrique */
async function rootCategories(): Promise<Map<string, Id>> {
    const cats = await Category.find().select("_id parent").lean();
    const parent = new Map(cats.map((c) => [String(c._id), c.parent ? String(c.parent) : null]));
    const root = (id: string): string => {
        let cur = id;
        for (let i = 0; i < 5 && parent.get(cur); i++) cur = parent.get(cur)!;
        return cur;
    };
    return new Map(cats.map((c) => [String(c._id), new mongoose.Types.ObjectId(root(String(c._id)))]));
}

type Winner = { post: Id; rank: number; value: number; category: Id | null };

/** Calcule les gagnants d'un prix pour une période */
async function computeAward(kind: AwardKindId, period: string, coverageStart: string | null): Promise<{ basis: "views" | "published"; winners: Winner[] }> {
    const meta = AWARD_KINDS[kind];
    const { from, to } = periodRange(meta.scope, period);
    const basis = meta.scope === "year" && meta.metric === "views" ? yearBasis(period, coverageStart) : "views";

    let scored: Scored[];
    if (meta.metric === "views") scored = basis === "published" ? await publishedThatYear(period) : await viewsBetween(from, to);
    else scored = await countBetween(meta.metric, from, to);

    // Seuls les articles toujours en ligne sont primés
    const online = await onlinePosts(scored.map((s) => s.post));
    let eligible = scored.filter((s) => online.has(String(s.post)));

    if (kind === "month-rookie") {
        // Publié dans le mois même
        const start = parisMidnight(from), end = parisMidnight(addDays(to, 1));
        eligible = eligible.filter((s) => {
            const at = online.get(String(s.post))?.publishedAt;
            return at && at >= start && at < end;
        });
    }

    if (kind === "year-category") {
        // Le premier de chaque rubrique de premier niveau
        const roots = await rootCategories();
        const best = new Map<string, Scored & { category: Id }>();
        for (const s of eligible) {
            const cats = (online.get(String(s.post))?.categories ?? []) as Id[];
            for (const c of new Set(cats.map((c) => roots.get(String(c))).filter(Boolean).map(String))) {
                const cur = best.get(c);
                if (!cur || s.value > cur.value) best.set(c, { ...s, category: new mongoose.Types.ObjectId(c) });
            }
        }
        const winners = [...best.values()].filter((s) => s.value >= meta.min).map((s) => ({ post: s.post, rank: 1, value: s.value, category: s.category }));
        return { basis, winners };
    }

    return { basis, winners: pickWinners(eligible, meta.top, meta.min).map((w) => ({ post: w.post, rank: w.rank, value: w.value, category: null })) };
}

/**
 * Décerne les prix des périodes terminées qui ne l'ont pas encore été
 * (tâche planifiée « awards »). Idempotent : une période déjà examinée n'est
 * jamais recalculée, même sans gagnant. Le premier passage rattrape tout
 * l'historique disponible. `dryRun` : calcule sans rien enregistrer et
 * renvoie les gagnants (aperçu du palmarès).
 */
export async function runAwards(
    today = parisDay(),
    opts: { dryRun?: boolean } = {}
): Promise<{ awarded: string[]; empty: number; preview: { kind: AwardKindId; period: string; basis: string; winners: Winner[] }[] }> {
    await connectDB();
    const first = await ViewDay.findOne().sort({ day: 1 }).select("day").lean();
    const coverageStart = first?.day ?? null;
    const periods = closedPeriods(today, coverageStart);
    const done = new Set((await Award.find().select("kind period").lean()).map((a) => `${a.kind}:${a.period}`));

    const awarded: string[] = [];
    const preview: { kind: AwardKindId; period: string; basis: string; winners: Winner[] }[] = [];
    let empty = 0;
    for (const kind of AWARD_KIND_IDS) {
        for (const period of periods[AWARD_KINDS[kind].scope]) {
            const key = `${kind}:${period}`;
            if (done.has(key)) continue;
            const { basis, winners } = await computeAward(kind, period, coverageStart);
            if (opts.dryRun) {
                if (winners.length) preview.push({ kind, period, basis, winners });
                continue;
            }
            try {
                await Award.create({ kind, period, basis, winners });
            } catch (error) {
                // Deux passages en même temps : l'autre l'a déjà enregistré
                if ((error as { code?: number }).code === 11000) continue;
                throw error;
            }
            if (winners.length) awarded.push(key);
            else empty++;
        }
    }
    return { awarded, empty, preview };
}

/* ─── Lecture ─── */

/* eslint-disable @typescript-eslint/no-explicit-any -- documents « lean » de Mongoose */
function toWins(award: any): (AwardWin & { post: string })[] {
    return (award.winners || []).map((w: any) => ({
        post: String(w.post),
        kind: award.kind,
        period: award.period,
        rank: w.rank,
        value: w.value || 0,
        basis: award.basis || "views",
        category: w.category?.slug ? { slug: w.category.slug, name: w.category.name, color: w.category.color } : null,
    }));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Tous les prix décernés (quelques centaines au plus), gardés 10 min en mémoire.
 * Un article primé puis renvoyé en correction (ou retiré) perd l'affichage de
 * ses prix tant qu'il n'est pas de nouveau en ligne : badges, aperçu, palmarès, équipe.
 */
export function allAwards(): Promise<(AwardWin & { post: string })[]> {
    return memoized("awards:all", 10 * 60_000, async () => {
        await connectDB();
        const docs = await Award.find({ "winners.0": { $exists: true } })
            .populate({ path: "winners.category", select: "slug name color" })
            .lean();
        const wins = docs.flatMap(toWins);
        const online = new Set((await Post.find({ _id: { $in: [...new Set(wins.map((w) => w.post))] }, ...AWARDABLE() }).select("_id").lean()).map((d) => String(d._id)));
        return wins.filter((w) => online.has(w.post));
    });
}

/** Prix d'un article ; liste vide si la base est injoignable (build sans base) */
export async function awardsOf(postId: string): Promise<AwardWin[]> {
    try {
        return (await allAwards()).filter((w) => w.post === postId);
    } catch {
        return [];
    }
}

/* ─── Prix des rédacteurs et des correcteurs ─── */

/** À qui revient l'article primé : ses auteurs et son correcteur (compte, ou profil d'auteur des anciens articles) */
interface Credit {
    slug: string;
    title: string;
    authors: string[];
    correctorMember: string | null;
    /** Seulement quand l'article n'a pas de correcteur avec un compte (même règle que la page Équipe) */
    correctorAuthor: string | null;
}

/** Prix décernés et crédits de chaque article primé, gardés 10 min en mémoire */
function awardCredits(): Promise<{ wins: (AwardWin & { post: string })[]; credits: Map<string, Credit> }> {
    return memoized("awards:credits", 10 * 60_000, async () => {
        const wins = await allAwards();
        const posts = await Post.find({ _id: { $in: [...new Set(wins.map((w) => w.post))] }, status: "published" })
            .select("slug title authors corrector")
            .lean();
        const credits = new Map<string, Credit>(
            posts.map((p) => {
                const member = p.corrector?.member ? String(p.corrector.member) : null;
                return [
                    String(p._id),
                    {
                        slug: p.slug,
                        title: p.title,
                        authors: (p.authors || []).map(String),
                        correctorMember: member,
                        correctorAuthor: !member && p.corrector?.author ? String(p.corrector.author) : null,
                    },
                ];
            })
        );
        return { wins: wins.filter((w) => credits.has(w.post)), credits };
    });
}

/** Nombre de prix par personne (page Équipe) : articles écrits (par profil d'auteur) et articles corrigés (par compte ou par profil) */
export async function awardCountsByPerson(): Promise<{ written: Map<string, number>; correctedByMember: Map<string, number>; correctedByAuthor: Map<string, number> }> {
    const written = new Map<string, number>();
    const correctedByMember = new Map<string, number>();
    const correctedByAuthor = new Map<string, number>();
    const add = (m: Map<string, number>, k: string | null) => k && m.set(k, (m.get(k) ?? 0) + 1);
    try {
        const { wins, credits } = await awardCredits();
        for (const w of wins) {
            const c = credits.get(w.post)!;
            for (const a of c.authors) add(written, a);
            add(correctedByMember, c.correctorMember);
            add(correctedByAuthor, c.correctorAuthor);
        }
    } catch {
        // Base injoignable : pas de prix affichés
    }
    return { written, correctedByMember, correctedByAuthor };
}

export type PersonAward = AwardWin & { post: string; slug: string; title: string };

/** Prix d'une personne (page auteur) : ceux de ses articles et ceux des articles qu'elle a corrigés */
export async function personAwards(authorId: string): Promise<{ written: PersonAward[]; corrected: PersonAward[] }> {
    try {
        const { wins, credits } = await awardCredits();
        // Ses comptes (un profil d'auteur peut être relié à un compte Workyt qui corrige)
        const members = new Set((await Member.find({ author: authorId }).select("_id").lean()).map((m) => String(m._id)));
        const written: PersonAward[] = [];
        const corrected: PersonAward[] = [];
        for (const w of wins) {
            const c = credits.get(w.post)!;
            const award = { ...w, slug: c.slug, title: c.title };
            if (c.authors.includes(authorId)) written.push(award);
            if (c.correctorAuthor === authorId || (c.correctorMember && members.has(c.correctorMember))) corrected.push(award);
        }
        const order = (a: PersonAward, b: PersonAward) => AWARD_KINDS[b.kind].prestige - AWARD_KINDS[a.kind].prestige || b.period.localeCompare(a.period) || a.rank - b.rank;
        return { written: written.sort(order), corrected: corrected.sort(order) };
    } catch {
        return { written: [], corrected: [] };
    }
}
