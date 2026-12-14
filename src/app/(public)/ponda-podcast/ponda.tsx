import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronRight, Mic } from "lucide-react";
import { getPondaCategory, listPosts, type PostCardView } from "@/lib/content";
import { archiveMetadata, jsonLdString, pondaJsonLd } from "@/lib/seo";
import { EMPTY_PONDA, PONDA, PONDA_PLATFORMS_URL, episodeLabel, formatDuration } from "@/lib/ponda";
import { getSettings } from "@/lib/settings";
import { formatDate } from "@/lib/format";
import { SITE } from "@/lib/site";
import PostCard from "@/components/PostCard";
import Pagination from "@/components/Pagination";
import Sidebar from "@/components/Sidebar";

/** Ponda Podcast : /ponda-podcast/ et /ponda-podcast/page/<n>/ */
export function pondaMetadata(page: number): Metadata {
    return archiveMetadata({
        title: "Ponda Podcast, l'émission du blog",
        description: PONDA.description,
        path: PONDA.path,
        page,
        card: { title: PONDA.name, kicker: "Émission" },
    });
}

/**
 * Page de l'émission, aux couleurs du panda (nuit, vert, orange, crème) : le
 * « studio » en tête avec le dernier épisode, puis les épisodes numérotés, à
 * côté de la colonne du blog. Les couleurs et le grain sont du CSS pur
 * (.ponda-*, globals.css) : rien à télécharger en plus.
 */
export default async function PondaPage({ page }: { page: number }) {
    const cat = await getPondaCategory();
    const empty = { items: [] as PostCardView[], total: 0, page, pages: 1 };
    const [episodes, audio, settings] = await Promise.all([
        // Base injoignable (build sans base, par exemple) : page vide, régénérée 5 min plus tard
        cat ? listPosts({ page, perPage: SITE.postsPerPage, category: cat.id }).catch(() => empty) : empty,
        // Articles des autres rubriques qui ont des extraits audio (première page seulement)
        page === 1 ? listPosts({ perPage: 4, hasAudio: true, notCategoryIds: cat ? [cat.id] : [], withTotal: false }).catch(() => empty) : empty,
        getSettings(),
    ]);
    // Page au-delà de la dernière : introuvable (et non une page vide indexée)
    if (page > 1 && episodes.items.length === 0) notFound();

    // Épisodes du plus récent au plus ancien : numéro choisi dans l'éditeur, sinon compté depuis le total
    const number = (i: number) => episodes.items[i]?.ponda?.episode ?? episodes.total - ((episodes.page - 1) * SITE.postsPerPage + i);
    const latest = page === 1 ? episodes.items[0] : undefined;
    const { youtube, discord } = settings.social;

    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(pondaJsonLd(episodes.items)) }} />

            {/* ─── Le studio : l'émission et son dernier épisode ─── */}
            <section className="mt-3 px-2 sm:mt-4 sm:px-4 lg:px-5">
                <div className="ponda-studio rounded-[26px] sm:rounded-[36px]">
                    <div className={`relative mx-auto grid max-w-[1360px] items-center gap-10 px-5 pb-12 pt-6 sm:px-8 sm:pb-14 sm:pt-8 ${latest ? "lg:grid-cols-[minmax(0,1fr)_460px] lg:gap-14" : ""}`}>
                        <div className="min-w-0">
                            <nav className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-white/70" aria-label="Fil d'Ariane">
                                <Link href="/">{SITE.name}</Link>
                                <ChevronRight className="h-3 w-3" />
                                <span>{PONDA.name}</span>
                            </nav>
                            <h1 className="mt-7">
                                {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG, déjà léger */}
                                <img src={PONDA.logoDark} alt={PONDA.name} {...PONDA.logoSize} className="h-16 w-auto sm:h-20" />
                            </h1>
                            <p className="mt-6 max-w-xl font-display text-[28px] leading-[1.1] sm:text-[38px]">
                                L&apos;émission en direct du blog&nbsp;: <span className="text-[#2FBF71]">orientation, études et vie étudiante.</span>
                            </p>
                            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-white/70">
                                Des lives avec des invités qui connaissent leur sujet, à revoir en vidéo, à écouter en podcast et à lire en résumé sur le blog.
                            </p>
                            <div className="mt-7 flex flex-wrap gap-2.5">
                                {youtube && (
                                    <a href={youtube} target="_blank" rel="noopener noreferrer" className="ponda-btn ponda-btn--orange">
                                        Regarder sur YouTube
                                    </a>
                                )}
                                <a href={PONDA_PLATFORMS_URL} target="_blank" rel="noopener noreferrer" className="ponda-btn ponda-btn--ghost">
                                    Écouter sur toutes les plateformes ↗
                                </a>
                            </div>
                        </div>

                        {latest && (
                            <Link href={`/${latest.slug}/`} className="group block min-w-0">
                                <span className="ponda-kicker">Dernier épisode</span>
                                <span className="ponda-thumb mt-3 block">
                                    {latest.featuredImage && (
                                        <Image
                                            src={latest.featuredImage.url}
                                            alt=""
                                            fill
                                            fetchPriority="high"
                                            loading="eager"
                                            sizes="(min-width: 1024px) 460px, 100vw"
                                            className="object-cover"
                                        />
                                    )}
                                    <span className="ponda-ep absolute left-3 top-3">{episodeLabel(latest.ponda ?? EMPTY_PONDA, number(0))}</span>
                                    <span className="ponda-yt-play" aria-hidden="true" />
                                    {latest.ponda?.durationMin && <span className="ponda-dur">{formatDuration(latest.ponda.durationMin)}</span>}
                                </span>
                                <span className="mt-4 block font-display text-[21px] leading-snug group-hover:underline sm:text-[23px]">{latest.title}</span>
                                <span className="mt-1.5 block text-sm text-white/65">
                                    {latest.ponda?.guests.length ? `Avec ${guestNames(latest.ponda.guests)} · ` : ""}
                                    {formatDate(latest.ponda?.liveDate ?? latest.publishedAt)}
                                </span>
                            </Link>
                        )}
                    </div>
                </div>
            </section>

            {/* ─── Les épisodes, à côté de la colonne du blog ─── */}
            <div className="mx-auto grid max-w-[1240px] gap-12 px-6 pb-20 pt-12 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="font-display text-[32px]">Les épisodes</h2>
                        {episodes.total > 0 && (
                            <p className="text-sm text-ink/65">
                                {episodes.total} épisode{episodes.total > 1 ? "s" : ""}
                                {page > 1 && ` · page ${page} sur ${episodes.pages}`}
                            </p>
                        )}
                    </div>

                    {episodes.items.length === 0 ? (
                        <div className="mt-6 rounded-[24px] border border-dashed border-ink/15 bg-white p-10 text-center text-ink/65">Les premiers épisodes arrivent bientôt.</div>
                    ) : (
                        <div className="mt-6 grid gap-5">
                            {episodes.items.map((p, i) => (
                                <EpisodeCard key={p.id} post={p} number={number(i)} />
                            ))}
                        </div>
                    )}
                    <Pagination base={PONDA.path} page={episodes.page} pages={episodes.pages} />

                    {page === 1 && (
                        <div className="ponda-end mt-6">
                            <div className="flex items-center gap-4">
                                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px] bg-[#17151F] text-[#FFF4E6]">
                                    <Mic className="h-6 w-6" />
                                </span>
                                <div>
                                    <p className="font-display text-[21px] leading-tight">Le prochain épisode se prépare</p>
                                    <p className="mt-1 text-sm opacity-80">Un sujet que tu aimerais entendre, ou un invité à nous présenter&nbsp;?</p>
                                </div>
                            </div>
                            {discord && (
                                <a href={discord} target="_blank" rel="noopener noreferrer" className="ponda-btn">
                                    Proposer un sujet
                                </a>
                            )}
                        </div>
                    )}

                    {audio.items.length > 0 && (
                        <section className="mt-16">
                            <h2 className="section-title font-display text-[32px]">Articles à écouter</h2>
                            <p className="mt-3 text-ink/65">Des articles du blog avec des extraits audio de leurs auteurs.</p>
                            <div className="mt-7 grid gap-x-6 gap-y-10 sm:grid-cols-2">
                                {audio.items.map((p) => (
                                    <PostCard key={p.id} post={p} />
                                ))}
                            </div>
                        </section>
                    )}
                </div>
                <Sidebar />
            </div>
        </>
    );
}

/** « Zohra C. », « Zohra C. et Karim B. », « Zohra C., Karim B. et Léa M. » */
function guestNames(guests: { name: string }[]): string {
    const names = guests.map((g) => g.name);
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names.at(-1)}` : names[0] ?? "";
}

/** Un épisode : miniature du live, numéro, titre, intervenants et extrait ; toute la carte mène à l'épisode */
function EpisodeCard({ post, number }: { post: PostCardView; number: number }) {
    const info = post.ponda ?? EMPTY_PONDA;
    return (
        <Link href={`/${post.slug}/`} className="ponda-card group grid gap-5 p-3.5 sm:grid-cols-[260px_minmax(0,1fr)] sm:gap-6">
            <span className="ponda-thumb block">
                {post.featuredImage && <Image src={post.featuredImage.url} alt="" fill sizes="(min-width: 640px) 260px, 100vw" className="object-cover" />}
                <span className="ponda-ep absolute left-2.5 top-2.5">{episodeLabel(info, number, true)}</span>
                <span className="ponda-yt-play ponda-yt-play--sm" aria-hidden="true" />
                {info.durationMin && <span className="ponda-dur">{formatDuration(info.durationMin)}</span>}
            </span>
            <span className="block min-w-0 py-1 sm:pr-3">
                <span className="ponda-num">
                    {episodeLabel(info, number)} · {info.liveDate ? `live du ${formatDate(info.liveDate)}` : formatDate(post.publishedAt)}
                </span>
                <h3 className="mt-2 font-display text-[21px] leading-snug sm:text-[23px]">{post.title}</h3>
                {info.guests.length > 0 && <span className="mt-1.5 block text-sm font-semibold text-ink/75">Avec {guestNames(info.guests)}</span>}
                {post.excerpt && <span className="mt-2 line-clamp-2 block text-sm leading-relaxed text-ink/65">{post.excerpt}</span>}
                <span className="ponda-btn ponda-btn--small mt-4">
                    Lire l&apos;épisode · {post.readingMinutes} min <ArrowRight className="h-3.5 w-3.5" />
                </span>
            </span>
        </Link>
    );
}
