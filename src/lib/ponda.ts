/**
 * Ponda Podcast : l'émission du blog. C'est une rubrique comme les autres pour
 * la rédaction (slug « ponda-podcast »), mais elle a sa propre page,
 * /ponda-podcast/, et son logo (le panda au micro), repris sur chaque épisode.
 */
export const PONDA = {
    slug: "ponda-podcast",
    name: "Ponda Podcast",
    path: "/ponda-podcast/",
    logo: "/ponda-podcast.svg",
    /** Même logo, texte crème, pour le thème sombre */
    logoDark: "/ponda-podcast-dark.svg",
    logoSize: { width: 5354, height: 1510 },
    tagline: "L'émission du blog Workyt",
    description: "Ponda Podcast, l'émission du blog Workyt : des épisodes à écouter, courts ou longs, et des articles avec des extraits audio pour aller plus loin.",
} as const;

/** Adresse d'une rubrique : /category/<slug>/, sauf Ponda Podcast qui a sa page */
export function categoryHref(slug: string): string {
    return slug === PONDA.slug ? PONDA.path : `/category/${slug}/`;
}

/** L'article est-il un épisode de Ponda Podcast ? */
export function isPondaPost(post: { categories: { slug: string }[] }): boolean {
    return post.categories.some((c) => c.slug === PONDA.slug);
}

/** Lien « toutes les plateformes » de l'émission (Ausha), si l'épisode n'en donne pas */
export const PONDA_PLATFORMS_URL = "https://smartlink.ausha.co/ponda-podcast";

export interface PondaMedia {
    /** Identifiant de la vidéo YouTube du live (11 caractères) */
    youtubeId: string | null;
    spotifyUrl: string | null;
    platformsUrl: string;
}

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Première vidéo YouTube de l'article (bloc de l'éditeur ou repris de WordPress) */
const YT_BLOCK =
    /<div\b[^>]*(?:data-youtube-video|class="wk-video")[^>]*>\s*<iframe\b[^>]*\bsrc="https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})[^"]*"[^>]*>\s*<\/iframe>\s*<\/div>/;
const SPOTIFY = /href="(https:\/\/open\.spotify\.com\/(?:episode|show)\/[A-Za-z0-9]+)[^"]*"/;
const AUSHA = /href="(https:\/\/smartlink\.ausha\.co\/[\w\-/]+)"/;

/**
 * Épisode Ponda (HTML déjà assaini) : la vidéo du live devient le lecteur de
 * l'émission. Une simple miniature tant qu'on ne clique pas (le lecteur
 * YouTube pèse lourd : il ne se charge qu'à la demande), avec les liens
 * d'écoute. Le paragraphe qui ne contenait que le lien Spotify est retiré :
 * il est repris dans le lecteur. Les citations de l'invité prennent sa
 * signature (« — Prénom N. » en fin de citation).
 */
export function pondaEpisode(html: string, guests: PondaGuest[] = []): { html: string; media: PondaMedia } {
    const youtubeId = html.match(YT_BLOCK)?.[1] ?? null;
    const spotifyUrl = html.match(SPOTIFY)?.[1] ?? null;
    const platformsUrl = html.match(AUSHA)?.[1] ?? PONDA_PLATFORMS_URL;
    const media = { youtubeId, spotifyUrl, platformsUrl };
    let out = pondaQuotes(html);
    const cards = guestCards(guests);
    if (!youtubeId) return { html: cards + out, media };

    if (spotifyUrl) {
        const bare = new RegExp(`<p>\\s*<a href="${spotifyUrl.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}[^"]*"[^>]*>[^<]*(?:<img class="wk-fav"[^>]*>)?</a>\\s*(?:<br ?/?>)?\\s*</p>`);
        out = out.replace(bare, "");
    }
    const ext = 'target="_blank" rel="noopener noreferrer"';
    const player =
        `<div class="ponda-player" id="episode">` +
        `<div class="ponda-links"><span class="ponda-link is-on"><i class="ponda-dot ponda-dot--yt"></i>Regarder le live</span>` +
        (spotifyUrl ? `<a class="ponda-link" href="${attr(spotifyUrl)}" ${ext}><i class="ponda-dot ponda-dot--spotify"></i>Écouter sur Spotify</a>` : "") +
        `<a class="ponda-link ponda-link--all" href="${attr(platformsUrl)}" ${ext}>Toutes les plateformes ↗</a></div>` +
        `<a class="ponda-yt" href="https://www.youtube.com/watch?v=${youtubeId}" data-yt="${youtubeId}" ${ext} aria-label="Lancer la vidéo du live">` +
        `<img src="https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg" alt="" width="480" height="360" decoding="async">` +
        `<span class="ponda-yt-play" aria-hidden="true"></span></a></div>`;
    out = out.replace(YT_BLOCK, player + cards);
    return { html: out, media };
}

/** Cartes « Au micro » : les intervenants de l'épisode, avec leurs initiales (aucune photo à charger) */
function guestCards(guests: PondaGuest[]): string {
    if (!guests.length) return "";
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const items = guests
        .map(
            (g) =>
                `<li class="ponda-guest"><span class="ponda-guest-av" aria-hidden="true">${esc(initials(g.name))}</span><span>` +
                `<strong>${esc(g.name)}</strong>${g.role ? `<em>${esc(g.role)}</em>` : ""}${g.bio ? `<span>${esc(g.bio)}</span>` : ""}</span></li>`
        )
        .join("");
    return `<section class="ponda-guests" aria-label="Au micro de l'épisode"><p class="ponda-guests-lab">Au micro de l'épisode</p><ul>${items}</ul></section>`;
}

/** Citation qui finit par « — Prénom N. » : la signature passe dans un <cite> */
function pondaQuotes(html: string): string {
    return html.replace(/<p>\s*[—–-]\s*([^<]{2,60}?)\s*<\/p>(\s*<\/blockquote>)/g, "<cite>$1</cite>$2");
}

/**
 * Fiche d'un épisode, remplie dans l'éditeur (onglet Article, quand la
 * rubrique Ponda Podcast est cochée). Tout est facultatif : sans numéro,
 * l'épisode prend son rang parmi les épisodes publiés.
 */
export interface PondaGuest {
    name: string;
    /** « conseillère d'orientation », « étudiant en médecine »… */
    role: string;
    /** Une ou deux phrases de présentation */
    bio: string;
}

/** Nombre d'intervenants par épisode */
export const PONDA_MAX_GUESTS = 6;

export interface PondaInfo {
    season: number | null;
    episode: number | null;
    /** Intervenants de l'épisode (invités), dans l'ordre d'affichage */
    guests: PondaGuest[];
    /** Date du live (AAAA-MM-JJ) */
    liveDate: string | null;
    /** Durée du live, en minutes */
    durationMin: number | null;
}

export const EMPTY_PONDA: PondaInfo = { season: null, episode: null, guests: [], liveDate: null, durationMin: null };

/** Fiche reçue de l'éditeur (ou lue en base) : nettoyée, bornée */
export function cleanPonda(v: unknown): PondaInfo {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const int = (x: unknown, max: number) => {
        const n = typeof x === "string" && x.trim() ? Number(x) : x;
        return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= max ? n : null;
    };
    const str = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");
    const date = (x: unknown) => {
        const s = x instanceof Date ? x.toISOString().slice(0, 10) : typeof x === "string" ? x.slice(0, 10) : "";
        return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
    };
    return {
        season: int(o.season, 99),
        episode: int(o.episode, 999),
        guests: (Array.isArray(o.guests) ? o.guests : [])
            .slice(0, PONDA_MAX_GUESTS)
            .map((g) => {
                const r = (g && typeof g === "object" ? g : {}) as Record<string, unknown>;
                return { name: str(r.name, 80), role: str(r.role, 120), bio: str(r.bio, 400) };
            })
            .filter((g) => g.name),
        liveDate: date(o.liveDate),
        durationMin: int(o.durationMin, 600),
    };
}

/** « 1 h 04 », « 45 min » */
export function formatDuration(min: number): string {
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** « S1 · Épisode 3 », « Épisode 3 », « S2 » (court : « S1 · Ép. 3 ») */
export function episodeLabel(info: Pick<PondaInfo, "season">, n: number, short = false): string {
    const ep = n > 0 ? `${short ? "Ép." : "Épisode"} ${n}` : "";
    return [info.season ? `S${info.season}` : "", ep].filter(Boolean).join(" · ");
}

/** Initiales de l'invité (pastille, sans photo à charger) */
export function initials(name: string): string {
    return name
        .split(/[\s-]+/)
        .filter((w) => /^\p{L}/u.test(w))
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join("");
}
