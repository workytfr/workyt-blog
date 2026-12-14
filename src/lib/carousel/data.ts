/**
 * Carrousel Instagram / LinkedIn d'un article : son contenu, modifiable dans
 * le dashboard avant le téléchargement. Partagé entre le serveur (rendu des
 * images) et l'éditeur du carrousel.
 *
 * Dans les textes : **gras** et ==surligné==, comme dans l'éditeur.
 */

export const CAROUSEL_SIZE = { width: 1080, height: 1350 };
export const MAX_POINTS = 6;
/** Points par diapositive « À retenir » */
export const POINTS_PER_SLIDE = 3;
/** Diapositives libres (texte à soi) au plus */
export const MAX_FREE = 4;

/**
 * Icônes Workyt proposées pour une diapositive libre : le choix reste dans la DA
 * (même famille que les titres de section des autres diapositives).
 */
export const FREE_ICONS = {
    revelation: "Idée",
    memo: "Mémo",
    remarque: "Remarque",
    definition: "Définition",
    exemple: "Exemple",
    attention: "Attention",
    objectif: "Objectif",
    favori: "Coup de cœur",
    quiz: "Question",
    info: "Info",
} as const;
export type FreeIcon = keyof typeof FREE_ICONS;

/** Diapositive libre : un titre de section, une accroche, un texte */
export interface FreeSlide {
    id: string;
    kicker: string;
    heading: string;
    text: string;
    icon: FreeIcon;
}

/** Taille du texte d'une diapositive : plus petit, normal, plus grand */
export type TextSize = -1 | 0 | 1;
export const SIZE_FACTOR: Record<TextSize, number> = { [-1]: 0.86, 0: 1, 1: 1.14 };

/**
 * Mise en forme choisie, toujours dans la grille Workyt : deux mises en page
 * pour la couverture et les points, trois tailles de texte, le cadrage de la photo.
 */
export interface CarouselLook {
    cover: "photo-top" | "photo-full";
    points: "list" | "cards";
    /** Par diapositive : cover, intro, points, end, free:<id> */
    sizes: Record<string, TextSize>;
    /** Cadrage de la photo en % (0 = bord gauche / haut), comme object-position */
    focus: { x: number; y: number };
}
export const DEFAULT_LOOK: CarouselLook = { cover: "photo-top", points: "list", sizes: {}, focus: { x: 50, y: 50 } };

export interface CarouselData {
    title: string;
    category: { name: string; color: string; slug: string } | null;
    readingMinutes: number;
    author: { name: string; title: string; avatar: string | null } | null;
    /** Correcteur·rice de l'article : nom et photo, à côté de l'auteur·rice */
    corrector: { name: string; avatar: string | null } | null;
    /** Photo de l'article : couverture, et en transparence sur la dernière page */
    image: string | null;
    intro: { heading: string; text: string };
    points: string[];
    quote: string;
    tags: string[];
    /** Adresse affichée sur la dernière page (sans https://) */
    url: string;
    /** Diapositives libres, écrites à la main */
    free: FreeSlide[];
    /** Ordre des diapositives entre la couverture et la fin : intro, points, free:<id> */
    order: string[];
    look: CarouselLook;
}

export type Run = { text: string; bold?: boolean; mark?: boolean };

/** « Un **mot** et un ==passage== » → morceaux de texte avec leur style */
export function parseRuns(s: string): Run[] {
    const runs: Run[] = [];
    const re = /\*\*(.+?)\*\*|==(.+?)==/g;
    let last = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
        if (m.index > last) runs.push({ text: s.slice(last, m.index) });
        runs.push(m[1] !== undefined ? { text: m[1], bold: true } : { text: m[2], mark: true });
        last = m.index + m[0].length;
    }
    if (last < s.length) runs.push({ text: s.slice(last) });
    return runs;
}

/** Diapositives : la couverture d'abord, la fin en dernier, le reste dans l'ordre choisi */
export type SlideKind =
    | { kind: "cover" }
    | { kind: "intro" }
    | { kind: "points"; from: number; to: number; part: number; parts: number }
    | { kind: "free"; id: string }
    | { kind: "end" };

/** Clé d'une diapositive (ordre, taille du texte) ; les diapositives de points partagent la leur */
export const slideKey = (s: SlideKind) => (s.kind === "free" ? `free:${s.id}` : s.kind);

/** Diapositives du milieu dans l'ordre choisi ; celles qui manquent à l'ordre viennent à la suite */
export function middleOrder(d: CarouselData): string[] {
    const present = [...(d.intro.text.trim() ? ["intro"] : []), ...(d.points.length ? ["points"] : []), ...d.free.map((f) => `free:${f.id}`)];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const k of [...d.order, ...present]) {
        if (present.includes(k) && !seen.has(k)) {
            seen.add(k);
            out.push(k);
        }
    }
    return out;
}

export function slidesOf(d: CarouselData): SlideKind[] {
    // Les points vides comptent : la diapositive reste là pendant qu'on l'écrit
    const points = d.points.length;
    const parts = Math.ceil(points / POINTS_PER_SLIDE);
    // Répartis à parts égales : 4 points font 2 + 2, pas 3 + 1
    const per = parts ? Math.ceil(points / parts) : 0;
    const slides: SlideKind[] = [{ kind: "cover" }];
    for (const k of middleOrder(d)) {
        if (k === "intro") slides.push({ kind: "intro" });
        else if (k === "points") for (let i = 0; i < parts; i++) slides.push({ kind: "points", from: i * per, to: Math.min(points, (i + 1) * per), part: i + 1, parts });
        else slides.push({ kind: "free", id: k.slice(5) });
    }
    slides.push({ kind: "end" });
    return slides;
}

/** Longueur lue (sans les marques **gras** et ==surligné==) */
export const plainLength = (t: string) => t.replace(/\*\*|==/g, "").trim().length;

/**
 * Taille de base du texte selon sa longueur : un texte court s'affiche en grand
 * (la page ne paraît pas vide), un texte long plus petit (elle ne déborde pas).
 * Les paliers restent dans l'échelle typographique du blog.
 */
export function fitSize(len: number, steps: [number, number][], min: number): number {
    for (const [upTo, size] of steps) if (len <= upTo) return size;
    return min;
}

/**
 * Mise en page d'une diapositive « À retenir » : taille du texte selon sa
 * longueur, et ce qui tient encore dessous (citation, encadré des mots-clés).
 * Une estimation (le générateur d'images ne mesure pas) : prudente, pour que
 * rien ne se chevauche jamais.
 */
export function pointsLayout(d: CarouselData, s: Extract<SlideKind, { kind: "points" }>) {
    const f = SIZE_FACTOR[d.look.sizes.points ?? 0];
    const cards = d.look.points === "cards";
    const pts = d.points.slice(s.from, s.to);
    const size = Math.round(f * fitSize(pts.reduce((a, p) => a + plainLength(p), 0), [[130, 52], [230, 46], [330, 42]], 38));
    const last = s.part === s.parts;
    const withQuote = last && !!d.quote.trim() && pts.length < POINTS_PER_SLIDE;
    const tags = d.tags.filter((t) => t.trim());
    const perLine = ((cards ? 36 : 40) * 38) / size;
    const used =
        250 +
        pts.reduce((h, p) => h + Math.ceil(Math.max(1, plainLength(p)) / perLine) * size * 1.5 + (cards ? 96 : 52), 0) +
        (withQuote ? 76 + Math.ceil(d.quote.length / 30) * 68 + 60 : 0);
    const tagsH = 72 + 28 + Math.ceil(tags.length / 3) * 72 + 80;
    const withTags = last && tags.length > 0 && used + tagsH < CAROUSEL_SIZE.height - 140;
    return { size, cards, withQuote, withTags, tagsLost: last && tags.length > 0 && !withTags };
}

export type Advice = { level: "empty" | "ok" | "full"; tip: string };

/**
 * Conseil de mise en page pour une diapositive : ni trop vide, ni trop chargée.
 * Des repères simples, ceux d'un carrousel qui se lit bien sur un téléphone.
 */
export function slideAdvice(d: CarouselData, s: SlideKind): Advice {
    const marked = (t: string) => /==.+?==|\*\*.+?\*\*/.test(t);
    if (s.kind === "cover") {
        const n = plainLength(d.title);
        if (n < 20) return { level: "empty", tip: "Titre très court : dis ce qu'on va apprendre (40 à 80 caractères)." };
        if (n > 95) return { level: "full", tip: "Titre long : vise moins de 80 caractères pour qu'il se lise d'un coup d'œil." };
        return { level: "ok", tip: "Titre bien dosé." };
    }
    if (s.kind === "intro") {
        const n = plainLength(d.intro.text);
        if (n < 110) return { level: "empty", tip: "Le post-it paraît vide : 2 ou 3 phrases (150 à 300 caractères)." };
        if (n > 340) return { level: "full", tip: "Beaucoup de texte : garde l'essentiel, le détail est dans l'article." };
        if (!marked(d.intro.text)) return { level: "ok", tip: "Astuce : ==surligne== l'idée clé pour guider l'œil." };
        return { level: "ok", tip: "Bien dosé." };
    }
    if (s.kind === "points") {
        const pts = d.points.slice(s.from, s.to);
        const n = pts.reduce((a, p) => a + plainLength(p), 0);
        if (pts.some((p) => !p.trim())) return { level: "empty", tip: "Un point est vide : écris-le ou retire-le." };
        if (n < 110) return { level: "empty", tip: "Peu de texte : ajoute un point ou développe-les (60 à 140 caractères chacun)." };
        if (n > 420) return { level: "full", tip: "Chargé : raccourcis un point, ou passe en taille A−." };
        if (pointsLayout(d, s).tagsLost) return { level: "full", tip: "Les mots-clés n'ont pas la place sous ces points : raccourcis-les ou passe en A−. Ils restent dans la légende." };
        if (!pts.some(marked)) return { level: "ok", tip: "Astuce : mets un mot de chaque point en **gras**." };
        return { level: "ok", tip: "Bien dosé." };
    }
    if (s.kind === "free") {
        const f = d.free.find((x) => x.id === s.id);
        if (!f) return { level: "ok", tip: "" };
        const n = plainLength(f.text);
        if (!f.heading.trim()) return { level: "empty", tip: "Écris une accroche : une phrase courte, qui donne envie." };
        if (n < 90) return { level: "empty", tip: "Développe un peu : 120 à 280 caractères remplissent bien la page." };
        if (n > 330) return { level: "full", tip: "Chargé : coupe en deux diapositives, ou passe en taille A−." };
        if (!marked(f.text)) return { level: "ok", tip: "Astuce : ==surligne== le passage à retenir." };
        return { level: "ok", tip: "Bien dosé." };
    }
    return { level: "ok", tip: "Page fixe : l'aperçu de l'article et le lien." };
}

const SLIDE_KEY = /^(cover|intro|points|end|free:[a-z0-9]{1,12})$/;

/** Contrôle de ce qui arrive du navigateur : longueurs bornées, types sûrs */
export function sanitizeCarousel(raw: unknown): CarouselData | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);
    const color = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : "#ff6a1a");
    const url = (v: unknown) => (typeof v === "string" && (/^https:\/\//.test(v) || /^\/(?!\/)/.test(v)) ? v.slice(0, 1000) : null);
    const look = obj(r.look);
    const focus = obj(look?.focus);
    const pct = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Math.round(Number(v) * 10) / 10)) : 50);
    const sizes: Record<string, TextSize> = {};
    for (const [k, v] of Object.entries(obj(look?.sizes) ?? {}).slice(0, 16)) if (SLIDE_KEY.test(k) && (v === -1 || v === 1)) sizes[k] = v;
    const free = (Array.isArray(r.free) ? r.free : [])
        .map(obj)
        .filter((f): f is Record<string, unknown> => !!f && typeof f.id === "string" && /^[a-z0-9]{1,12}$/.test(f.id))
        .slice(0, MAX_FREE)
        .map((f) => ({
            id: f.id as string,
            kicker: str(f.kicker, 30),
            heading: str(f.heading, 90),
            text: str(f.text, 420),
            icon: (typeof f.icon === "string" && f.icon in FREE_ICONS ? f.icon : "revelation") as FreeIcon,
        }));
    const cat = obj(r.category);
    const author = obj(r.author);
    const intro = obj(r.intro);
    const corrector = obj(r.corrector);
    const title = str(r.title, 160).trim();
    if (!title) return null;
    return {
        title,
        category: cat ? { name: str(cat.name, 40), color: color(cat.color), slug: str(cat.slug, 80) } : null,
        readingMinutes: Math.max(1, Math.min(120, Math.round(Number(r.readingMinutes) || 1))),
        author: author ? { name: str(author.name, 60), title: str(author.title, 80), avatar: url(author.avatar) } : null,
        corrector: corrector ? { name: str(corrector.name, 60), avatar: url(corrector.avatar) } : null,
        image: url(r.image),
        intro: { heading: str(intro?.heading, 90), text: str(intro?.text, 420) },
        points: (Array.isArray(r.points) ? r.points : []).slice(0, MAX_POINTS).map((p) => str(p, 220)),
        quote: str(r.quote, 140),
        tags: (Array.isArray(r.tags) ? r.tags : []).slice(0, 8).map((t) => str(t, 30)).filter(Boolean),
        url: str(r.url, 90),
        free,
        order: (Array.isArray(r.order) ? r.order : []).filter((k): k is string => typeof k === "string" && SLIDE_KEY.test(k)).slice(0, 12),
        look: {
            cover: look?.cover === "photo-full" ? "photo-full" : "photo-top",
            points: look?.points === "cards" ? "cards" : "list",
            sizes,
            focus: { x: pct(focus?.x), y: pct(focus?.y) },
        },
    };
}

/** Hashtag d'un mot-clé : « Numérique responsable » → « #NumériqueResponsable » */
const hashtag = (t: string) => `#${t.replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+(\p{L})/gu, (_, c: string) => c.toUpperCase()).replace(/\s+/g, "")}`;

/**
 * Légende proposée pour le réseau (à retoucher avant l'envoi) : titre,
 * résumé, appel à lire, mots-clés en hashtags. Instagram n'a pas de lien
 * cliquable dans la légende : « lien en bio ».
 */
export function defaultCaption(d: CarouselData, service: "instagram" | "linkedin"): string {
    const plain = (s: string) => s.replace(/\*\*|==/g, "").trim();
    const tags = d.tags.map((t) => t.trim()).filter(Boolean).map(hashtag);
    return [
        plain(d.title),
        plain(d.intro.text),
        service === "instagram" ? "📖 L'article complet est sur le blog : lien en bio." : `📖 L'article complet : https://${d.url.replace(/^https?:\/\//, "")}`,
        [...tags, "#Workyt"].join(" "),
    ]
        .filter(Boolean)
        .join("\n\n");
}
