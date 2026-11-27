/**
 * Prix du blog : la liste des prix, leurs périodes et le résumé affiché sur
 * les articles. Fonctions pures (sans base), testées dans tests/awards.test.ts.
 */
import { addDays, daysInMonth, mondayOf } from "./parisTime";

export type AwardScope = "week" | "month" | "year";
export type AwardMetric = "views" | "comments" | "reactions";

export interface AwardKind {
    /** Nom du prix */
    label: string;
    /** Ce qu'il récompense, pour la page palmarès */
    description: string;
    /** Icône du paquet workyt-icons */
    icon: string;
    scope: AwardScope;
    metric: AwardMetric;
    /** Nombre de lauréats (podium de 3 ou gagnant unique) */
    top: number;
    /** Minimum pour être primé : pas de prix sur une période trop calme */
    min: number;
    /** Ordre d'importance des badges (le plus grand d'abord) */
    prestige: number;
}

export const AWARD_KINDS = {
    "year-views": {
        label: "Article de l'année",
        description: "Les trois articles les plus lus de l'année.",
        icon: "trophee",
        scope: "year",
        metric: "views",
        top: 3,
        min: 100,
        prestige: 100,
    },
    "year-category": {
        label: "Lauriers de la rubrique",
        description: "L'article le plus lu de l'année dans chaque rubrique.",
        icon: "laurier",
        scope: "year",
        metric: "views",
        top: 1,
        min: 30,
        prestige: 90,
    },
    "year-reactions": {
        label: "Coup de cœur de l'année",
        description: "L'article qui a reçu le plus de réactions dans l'année.",
        icon: "coup-de-coeur",
        scope: "year",
        metric: "reactions",
        top: 1,
        min: 5,
        prestige: 85,
    },
    "year-comments": {
        label: "Débat de l'année",
        description: "L'article le plus commenté de l'année.",
        icon: "debat",
        scope: "year",
        metric: "comments",
        top: 1,
        min: 5,
        prestige: 80,
    },
    "month-views": {
        label: "Top du mois",
        description: "Les trois articles les plus lus du mois.",
        icon: "couronne",
        scope: "month",
        metric: "views",
        top: 3,
        min: 50,
        prestige: 60,
    },
    "month-rookie": {
        label: "Révélation du mois",
        description: "L'article publié dans le mois qui a été le plus lu ce mois-là.",
        icon: "revelation",
        scope: "month",
        metric: "views",
        top: 1,
        min: 20,
        prestige: 55,
    },
    "month-comments": {
        label: "Le plus commenté du mois",
        description: "L'article qui a reçu le plus de commentaires dans le mois.",
        icon: "debat",
        scope: "month",
        metric: "comments",
        top: 1,
        min: 3,
        prestige: 50,
    },
    "week-views": {
        label: "Top de la semaine",
        description: "Les trois articles les plus lus de la semaine, du lundi au dimanche.",
        icon: "podium",
        scope: "week",
        metric: "views",
        top: 3,
        min: 20,
        prestige: 30,
    },
} as const satisfies Record<string, AwardKind>;

export type AwardKindId = keyof typeof AWARD_KINDS;
export const AWARD_KIND_IDS = Object.keys(AWARD_KINDS) as AwardKindId[];

/** Premier palmarès annuel */
export const AWARDS_FIRST_YEAR = 2022;

/** Premier et dernier jour d'une période (« 2026-11-16 », « 2026-11 », « 2026 ») */
export function periodRange(scope: AwardScope, period: string): { from: string; to: string } {
    if (scope === "week") return { from: period, to: addDays(period, 6) };
    if (scope === "month") return { from: `${period}-01`, to: `${period}-${String(daysInMonth(period)).padStart(2, "0")}` };
    return { from: `${period}-01-01`, to: `${period}-12-31` };
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « semaine du 16 novembre 2026 », « novembre 2026 », « 2026 » */
export function periodLabel(scope: AwardScope, period: string): string {
    if (scope === "year") return period;
    const [y, m, d] = period.split("-").map(Number);
    if (scope === "month") return `${MONTHS[m - 1]} ${y}`;
    return `semaine du ${d === 1 ? "1er" : d} ${MONTHS[m - 1]} ${y}`;
}

/**
 * Périodes terminées qu'on peut primer au jour `today` :
 * - semaines et mois entièrement couverts par les lectures par jour (à partir de `coverageStart`, le plus ancien jour suivi) ;
 * - années depuis AWARDS_FIRST_YEAR (avant le suivi par jour, l'année est classée sur les articles publiés cette année-là).
 */
export function closedPeriods(today: string, coverageStart: string | null): Record<AwardScope, string[]> {
    const weeks: string[] = [];
    const months: string[] = [];
    if (coverageStart) {
        // Première semaine complète : le lundi de coverageStart s'il tombe ce jour-là, sinon le suivant
        let monday = mondayOf(coverageStart);
        if (monday < coverageStart) monday = addDays(monday, 7);
        for (; addDays(monday, 7) <= today; monday = addDays(monday, 7)) weeks.push(monday);

        let [y, m] = coverageStart.split("-").map(Number);
        if (!coverageStart.endsWith("-01")) [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
        const current = today.slice(0, 7);
        for (;;) {
            const month = `${y}-${String(m).padStart(2, "0")}`;
            if (month >= current) break;
            months.push(month);
            [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
        }
    }
    const years: string[] = [];
    for (let y = AWARDS_FIRST_YEAR; y < Number(today.slice(0, 4)); y++) years.push(String(y));
    return { week: weeks, month: months, year: years };
}

/** Une année est classée sur ses lectures par jour si le suivi couvrait tout le 1er janvier */
export function yearBasis(year: string, coverageStart: string | null): "views" | "published" {
    return coverageStart && coverageStart <= `${year}-01-01` ? "views" : "published";
}

/** Gagnants d'un classement : les `top` premiers au-dessus du minimum, ex æquo départagés par l'ordre reçu */
export function pickWinners<T extends { value: number }>(ranked: T[], top: number, min: number): (T & { rank: number })[] {
    return ranked
        .filter((r) => r.value >= min)
        .sort((a, b) => b.value - a.value)
        .slice(0, top)
        .map((r, i) => ({ ...r, rank: i + 1 }));
}

/* ─── Badges des articles ─── */

/** Un prix remporté par un article */
export interface AwardWin {
    kind: AwardKindId;
    period: string;
    rank: number;
    value: number;
    basis: "views" | "published";
    category: { slug: string; name: string; color: string } | null;
}

/** Badge affiché : un par prix, avec le meilleur rang et le nombre de fois */
export interface AwardBadge {
    kind: AwardKindId;
    icon: string;
    rank: number;
    count: number;
    /** Période du meilleur résultat (la plus récente à rang égal) */
    period: string;
    /** « Top du mois · octobre 2026 », « 3 fois Top de la semaine » */
    title: string;
    /** Texte de l'étiquette : ce que dit le prix, le rang seulement s'il n'est pas premier (« Article de l'année 2024 », « 2e du mois · octobre ») */
    text: string;
}

export function summarizeAwards(wins: AwardWin[], max = 3): AwardBadge[] {
    const byKind = new Map<AwardKindId, AwardWin[]>();
    for (const w of wins) byKind.set(w.kind, [...(byKind.get(w.kind) ?? []), w]);

    const badges: AwardBadge[] = [];
    for (const [kind, list] of byKind) {
        // Le prix par rubrique compte à part pour chaque rubrique ; ici un seul badge, le plus récent
        const best = [...list].sort((a, b) => a.rank - b.rank || b.period.localeCompare(a.period))[0];
        const meta: AwardKind = AWARD_KINDS[kind];
        const rankText = meta.top > 1 ? ` (${best.rank === 1 ? "1er" : `${best.rank}e`})` : "";
        const name = kind === "year-category" && best.category ? `${meta.label} ${best.category.name}` : meta.label;
        const title =
            list.length > 1
                ? `${list.length} fois ${meta.top > 1 ? `dans le ${name}` : name}, meilleur résultat : ${periodLabel(meta.scope, best.period)}${rankText}`
                : `${name} · ${periodLabel(meta.scope, best.period)}${rankText}`;
        badges.push({
            kind,
            icon: meta.icon,
            rank: best.rank,
            count: list.length,
            period: best.period,
            title,
            text: badgeText(kind, best),
        });
    }
    return badges
        .sort((a, b) => AWARD_KINDS[b.kind].prestige - AWARD_KINDS[a.kind].prestige || a.rank - b.rank || b.period.localeCompare(a.period))
        .slice(0, max);
}

/** « d'octobre », « de mars » */
const ofMonth = (period: string) => {
    const name = MONTHS[Number(period.slice(5, 7)) - 1];
    return /^[aeiou]/.test(name) ? `d'${name}` : `de ${name}`;
};

/** Texte court de l'étiquette d'un prix : son nom et sa période, le rang seulement pour un 2e ou un 3e */
export function badgeText(kind: AwardKindId, win: Pick<AwardWin, "period" | "rank" | "category">): string {
    const y = win.period.slice(0, 4);
    const second = win.rank > 1 ? `${win.rank}e` : null;
    switch (kind) {
        case "year-views":
            return second ? `${second} de l'année ${y}` : `Article de l'année ${y}`;
        case "year-category":
            return win.category ? `Lauriers ${win.category.name} ${y}` : `Lauriers ${y}`;
        case "year-reactions":
            return `Coup de cœur ${y}`;
        case "year-comments":
            return `Débat de l'année ${y}`;
        case "month-views":
            return second ? `${second} du mois ${ofMonth(win.period)}` : `Top du mois ${ofMonth(win.period)}`;
        case "month-rookie":
            return `Révélation ${ofMonth(win.period)}`;
        case "month-comments":
            return `Débat ${ofMonth(win.period)}`;
        case "week-views":
            return second ? `${second} de la semaine` : "Top de la semaine";
    }
}

/** « 1 234 vues », « 12 commentaires », « 1 réaction » */
export function metricLabel(metric: AwardMetric, value: number): string {
    const n = new Intl.NumberFormat("fr-FR").format(value);
    const word = metric === "views" ? "lecture" : metric === "comments" ? "commentaire" : "réaction";
    return `${n} ${word}${value > 1 ? "s" : ""}`;
}
