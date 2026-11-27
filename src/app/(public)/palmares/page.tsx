import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cardsByIds, type PostCardView } from "@/lib/content";
import { allAwards } from "@/lib/awards";
import { AWARD_KINDS, AWARD_KIND_IDS, metricLabel, periodLabel, type AwardKindId, type AwardWin } from "@/lib/awardRules";
import { archiveMetadata } from "@/lib/seo";
import { AwardMedal, RankChip } from "@/components/AwardBadges";
import { CategoryPill } from "@/components/ui";

// Les prix changent au plus une fois par nuit
export const revalidate = 3600;

const DESCRIPTION = "Les prix du blog Workyt : les articles les plus lus de la semaine, du mois et de l'année, les plus commentés, les coups de cœur et les lauriers de chaque rubrique.";

export const metadata: Metadata = archiveMetadata({
    title: "Palmarès du blog",
    description: DESCRIPTION,
    path: "/palmares/",
    card: { title: "Palmarès", kicker: "Les prix du blog" },
});

type Win = AwardWin & { post: string; card: PostCardView };

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const byRank = (a: Win, b: Win) => a.rank - b.rank;

/** Une ligne de lauréat : médaille et rang, vignette, titre, score */
function WinnerRow({ win, showRank = true }: { win: Win; showRank?: boolean }) {
    const meta = AWARD_KINDS[win.kind];
    return (
        <li className="group relative flex items-center gap-3">
            <span className="relative shrink-0">
                <AwardMedal icon={meta.icon} size="md" />
                {showRank && <RankChip rank={win.rank} />}
            </span>
            <span className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl bg-paper2">
                {win.card.featuredImage && <Image src={win.card.featuredImage.url} alt="" fill sizes="64px" className="object-cover" />}
            </span>
            <span className="min-w-0">
                <Link href={`/${win.card.slug}/`} className="line-clamp-2 text-sm font-semibold leading-snug after:absolute after:inset-0 group-hover:text-accentdark">
                    {win.card.title}
                </Link>
                <span className="mt-0.5 block text-xs text-ink/60">
                    {metricLabel(meta.metric, win.value)}
                    {win.basis === "published" && " au total"}
                </span>
            </span>
        </li>
    );
}

/** Une carte de prix : l'icône, le nom, les lauréats */
function AwardBlock({ kind, wins, title }: { kind: AwardKindId; wins: Win[]; title?: string }) {
    if (!wins.length) return null;
    const meta = AWARD_KINDS[kind];
    return (
        <div className="rounded-[22px] bg-white p-5 shadow-sm ring-1 ring-ink/5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink/55">{title ?? meta.label}</h4>
            <ul className="mt-3 space-y-3">
                {wins.sort(byRank).map((w) => (
                    <WinnerRow key={`${w.kind}${w.post}${w.rank}`} win={w} showRank={meta.top > 1} />
                ))}
            </ul>
        </div>
    );
}

/** Le podium de l'année : les trois articles les plus lus, en grand */
function YearPodium({ wins }: { wins: Win[] }) {
    // Ordre du podium à l'écran : 2, 1, 3 (le premier au centre) dès que la largeur le permet
    const order = [wins.find((w) => w.rank === 2), wins.find((w) => w.rank === 1), wins.find((w) => w.rank === 3)].filter(Boolean) as Win[];
    return (
        <ol className="grid items-start gap-5 sm:grid-cols-3">
            {order.map((w) => (
                <li key={w.post} className={`group relative ${w.rank === 1 ? "" : "max-sm:order-1 sm:mt-8"}`}>
                    <div className="relative aspect-[16/10] overflow-hidden rounded-[22px] bg-paper2">
                        {w.card.featuredImage && (
                            <Image src={w.card.featuredImage.url} alt="" fill sizes="(min-width: 640px) 33vw, 100vw" className="object-cover transition duration-500 group-hover:scale-105" />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-ink/70 to-transparent" />
                        <span className="absolute left-3 top-3">
                            <span className="relative inline-block">
                                <AwardMedal icon="trophee" size={w.rank === 1 ? "xl" : "lg"} onImage />
                                <RankChip rank={w.rank} />
                            </span>
                        </span>
                    </div>
                    <h4 className="mt-3 font-semibold leading-snug">
                        <Link href={`/${w.card.slug}/`} className="after:absolute after:inset-0 group-hover:text-accentdark">
                            {w.card.title}
                        </Link>
                    </h4>
                    <p className="mt-1 text-xs text-ink/60">
                        {metricLabel("views", w.value)}
                        {w.basis === "published" && " au total"}
                    </p>
                </li>
            ))}
        </ol>
    );
}

function YearSection({ year, wins }: { year: string; wins: Win[] }) {
    const of = (kind: AwardKindId, period = year) => wins.filter((w) => w.kind === kind && w.period === period);
    const podium = of("year-views");
    const categories = of("year-category").sort((a, b) => (a.category?.name ?? "").localeCompare(b.category?.name ?? "", "fr"));
    const hearts = of("year-reactions");
    const debates = of("year-comments");
    const months = [...new Set(wins.filter((w) => AWARD_KINDS[w.kind].scope === "month").map((w) => w.period))].sort().reverse();
    const weeks = [...new Set(wins.filter((w) => w.kind === "week-views").map((w) => w.period))].sort().reverse();
    const annual = podium.length + categories.length + hearts.length + debates.length > 0;

    return (
        <section id={`annee-${year}`} className="scroll-mt-24 border-t border-ink/10 pt-12">
            <h2 className="font-display text-[44px] leading-none sm:text-[56px]">{year}</h2>
            {!annual && <p className="mt-3 text-sm text-ink/60">Les prix de l&apos;année {year} seront décernés le 1er janvier.</p>}

            {podium.length > 0 && (
                <div className="mt-10">
                    <h3 className="section-title font-display text-[26px]">Articles de l&apos;année</h3>
                    {podium[0].basis === "published" && (
                        <p className="mt-2 text-sm text-ink/60">Classés sur les lectures totales des articles publiés en {year}, avant le suivi des lectures jour par jour.</p>
                    )}
                    <div className="mt-8">
                        <YearPodium wins={podium} />
                    </div>
                </div>
            )}

            {(hearts.length > 0 || debates.length > 0) && (
                <div className="mt-10 grid gap-5 sm:grid-cols-2">
                    <AwardBlock kind="year-reactions" wins={hearts} />
                    <AwardBlock kind="year-comments" wins={debates} />
                </div>
            )}

            {categories.length > 0 && (
                <div className="mt-12">
                    <h3 className="section-title font-display text-[26px]">Lauriers des rubriques</h3>
                    <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {categories.map((w) => (
                            <li key={w.post + w.category?.slug} className="group relative flex flex-col gap-3 rounded-[22px] bg-white p-5 shadow-sm ring-1 ring-ink/5">
                                <div className="flex items-center justify-between gap-3">
                                    {w.category && <CategoryPill category={{ ...w.category, id: w.category.slug, description: "", parentId: null }} />}
                                    <AwardMedal icon="laurier" size="md" />
                                </div>
                                <Link href={`/${w.card.slug}/`} className="font-semibold leading-snug after:absolute after:inset-0 group-hover:text-accentdark">
                                    {w.card.title}
                                </Link>
                                <span className="text-xs text-ink/60">
                                    {metricLabel("views", w.value)}
                                    {w.basis === "published" && " au total"}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {months.length > 0 && (
                <div className="mt-12">
                    <h3 className="section-title font-display text-[26px]">Mois par mois</h3>
                    <div className="mt-6 grid gap-5 lg:grid-cols-2">
                        {months.map((m) => (
                            <article key={m} className="rounded-[26px] bg-paper2/60 p-5 sm:p-6">
                                <h4 className="font-display text-[22px] capitalize">{MONTHS[Number(m.slice(5)) - 1]}</h4>
                                <div className="mt-4 grid gap-4">
                                    <AwardBlock kind="month-views" wins={of("month-views", m)} />
                                    <AwardBlock kind="month-rookie" wins={of("month-rookie", m)} />
                                    <AwardBlock kind="month-comments" wins={of("month-comments", m)} />
                                </div>
                            </article>
                        ))}
                    </div>
                </div>
            )}

            {weeks.length > 0 && (
                <details className="group/weeks mt-10 rounded-[22px] bg-white p-5 shadow-sm ring-1 ring-ink/5">
                    <summary className="flex cursor-pointer list-none items-center gap-3 font-semibold">
                        <AwardMedal icon="podium" size="sm" />
                        Tops de la semaine ({weeks.length})
                        <span className="ml-auto text-xs text-ink/55 group-open/weeks:hidden">Afficher</span>
                    </summary>
                    <div className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2">
                        {weeks.map((p) => (
                            <div key={p}>
                                <h4 className="text-xs font-bold uppercase tracking-wider text-ink/55">{periodLabel("week", p)}</h4>
                                <ul className="mt-3 space-y-3">
                                    {of("week-views", p)
                                        .sort(byRank)
                                        .map((w) => (
                                            <WinnerRow key={w.post} win={w} />
                                        ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </details>
            )}
        </section>
    );
}

export default async function PalmaresPage() {
    // Base injoignable (build sans base) : page vide, régénérée plus tard
    const raw = await allAwards().catch(() => []);
    const cards = await cardsByIds([...new Set(raw.map((w) => w.post))]).catch(() => new Map<string, PostCardView>());
    const wins: Win[] = raw.flatMap((w) => {
        const card = cards.get(w.post);
        return card ? [{ ...w, card }] : [];
    });
    const years = [...new Set(wins.map((w) => w.period.slice(0, 4)))].sort().reverse();

    return (
        <div className="mx-auto max-w-[1240px] px-6 pb-20 pt-12">
            <header className="max-w-3xl">
                <p className="eyebrow">Palmarès</p>
                <h1 className="mt-3 font-display text-[44px] leading-[1.05] sm:text-[60px]">Les prix du blog</h1>
                <p className="mt-4 text-[16px] leading-relaxed text-ink/65">
                    Chaque semaine, chaque mois et chaque année, le blog récompense les articles que vous avez le plus lus, commentés et aimés. Les médailles apparaissent aussi
                    sur l&apos;image des articles primés, avec leur rang.
                </p>
            </header>

            {/* Les prix et ce qu'ils récompensent */}
            <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {AWARD_KIND_IDS.map((k) => (
                    <li key={k} className="flex gap-3 rounded-[20px] bg-white p-4 shadow-sm ring-1 ring-ink/5">
                        <AwardMedal icon={AWARD_KINDS[k].icon} size="md" />
                        <span>
                            <span className="block text-sm font-semibold">{AWARD_KINDS[k].label}</span>
                            <span className="mt-0.5 block text-xs leading-snug text-ink/60">{AWARD_KINDS[k].description}</span>
                        </span>
                    </li>
                ))}
            </ul>

            {years.length > 1 && (
                <nav className="mt-10 flex flex-wrap gap-2" aria-label="Années">
                    {years.map((y) => (
                        <a key={y} href={`#annee-${y}`} className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold shadow-sm ring-1 ring-ink/10 hover:bg-paper2">
                            {y}
                        </a>
                    ))}
                </nav>
            )}

            {years.length === 0 ? (
                <div className="mt-12 rounded-[24px] border border-dashed border-ink/15 bg-white p-10 text-center text-ink/65">Le premier palmarès arrive bientôt.</div>
            ) : (
                <div className="mt-12 space-y-16">
                    {years.map((y) => (
                        <YearSection key={y} year={y} wins={wins.filter((w) => w.period.startsWith(y))} />
                    ))}
                </div>
            )}
        </div>
    );
}
