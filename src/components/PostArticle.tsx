// Formules LaTeX : styles KaTeX chargés par les pages d'article seulement (plus sur tout le site)
import "katex/dist/katex.min.css";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Calendar, ChevronRight, Clock, MessageCircle } from "lucide-react";
import type { PostCardView, PostView } from "@/lib/content";
import { renderArticle, splitAtModules } from "@/lib/render";
import { isAffiliateHref } from "@/lib/modules/types";
import ModuleView from "@/components/modules/ModuleView";
import Sources from "@/components/modules/Sources";
import { ProductComparison } from "@/components/modules/Reviews";
import { postJsonLd, jsonLdString } from "@/lib/seo";
import { absoluteUrl, SITE } from "@/lib/site";
import { formatDate } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { Avatar, CategoryPill, CreditBadge } from "@/components/ui";
import ShareBar from "@/components/ShareBar";
import Sidebar from "@/components/Sidebar";
import TocRail from "@/components/TocRail";
import Comments from "@/components/Comments";
import Reactions from "@/components/Reactions";
import { listComments, reactionCounts } from "@/lib/comments";
import PostCard from "@/components/PostCard";
import ViewCounter from "@/components/ViewCounter";
import AwardBadges from "@/components/AwardBadges";
import TableZoom from "@/components/TableZoom";
import EmbedLoader from "@/components/EmbedLoader";
import Script from "next/script";
import { EMPTY_PONDA, PONDA, categoryHref, episodeLabel, formatDuration, isPondaPost, pondaEpisode } from "@/lib/ponda";
import { pondaEpisodeNumber } from "@/lib/content";
import PondaPlayer from "@/components/PondaPlayer";
import { VOKYT, renderVokyt } from "@/lib/vokyt";

/**
 * Mise en page d'un article (Pixwell au style Workyt) : héros avec l'image à
 * la une derrière le titre, contenu, partage, widgets, auteurs, articles
 * liés. Utilisée par la page publique et par l'aperçu de la rédaction.
 */
export default async function PostArticle({
    post,
    previous,
    next,
    related,
    preview = false,
}: {
    post: PostView;
    previous: PostCardView | null;
    next: PostCardView | null;
    related: PostCardView[];
    preview?: boolean;
}) {
    const url = absoluteUrl(`/${post.slug}/`);
    // Commentaires publiés et réactions : dans la page (référencement) ; l'aperçu de la rédaction n'en a pas
    const [comments, reactions] = preview ? [[], {}] : await Promise.all([listComments(post.id), reactionCounts(post.id)]);
    // Réseaux de l'association (réglages) : `sameAs` du JSON-LD
    const social = preview ? undefined : (await getSettings()).social;
    const img = post.featuredImage;

    // Modules (lot 4) : ceux placés dans le texte s'y affichent, les autres à la fin ; les sources en dernier
    const sources = post.modules.flatMap((m) => (m.type === "sources" ? m.data.items : []));
    // Sommaire : carte avant le premier titre, et version collante dans la colonne
    const { html, toc } = renderArticle(post.contentHtml, { linkIcons: true, sourceIds: sources.map((s) => s.id), affiliates: post.affiliates, featuredUrl: img?.url, responsiveImages: true });
    // Extraits audio Vokyt : le lecteur remplace le bloc, après l'assainissement
    const audio = await renderVokyt(html);
    // Épisode Ponda Podcast : lecteur de l'émission (vidéo du live + liens d'écoute) et mise en page « studio »
    const ponda = isPondaPost(post);
    const info = post.ponda ?? EMPTY_PONDA;
    const episode = ponda ? pondaEpisode(audio.html, info.guests) : null;
    const studio = !!episode?.media.youtubeId;
    // Numéro choisi dans l'éditeur, sinon le rang de l'épisode parmi ceux publiés
    const pondaCat = studio && !info.episode ? post.categories.find((c) => c.slug === PONDA.slug) : undefined;
    const episodeNumber = info.episode ?? (pondaCat ? await pondaEpisodeNumber(pondaCat.id, post.publishedAt) : 0);
    const live = [info.liveDate ? `Live du ${formatDate(info.liveDate)}` : "Live en rediffusion", info.durationMin ? formatDuration(info.durationMin) : ""].filter(Boolean).join(" · ");
    const parts = splitAtModules(episode?.html ?? audio.html);
    const placed = new Set(parts.flatMap((p) => ("moduleId" in p ? [p.moduleId] : [])));
    const byId = new Map(post.modules.map((m) => [m.id, m]));
    const atEnd = post.modules.filter((m) => !placed.has(m.id) && m.type !== "sources");
    const products = post.modules.flatMap((m) => (m.type === "productReview" ? [m.data] : []));
    const cited = new Set([...post.contentHtml.matchAll(/data-source="([^"]+)"/g)].map((m) => m[1]));
    // Mention obligatoire dès qu'un lien affilié est présent (texte ou module)
    const affiliate =
        /href="\/go\//.test(post.contentHtml) ||
        post.modules.some((m) => (m.type === "productReview" || m.type === "favorite" || m.type === "guestFavorite") && isAffiliateHref(m.data.link));

    // Morceaux du héros, communs au héros d'article et au « studio » de Ponda Podcast
    const crumbs = (
        <nav className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-semibold text-white/75" aria-label="Fil d'Ariane">
            <Link href="/">{SITE.name}</Link>
            {post.primaryCategory && (
                <>
                    <ChevronRight className="h-3 w-3" />
                    <Link href={categoryHref(post.primaryCategory.slug)}>{post.primaryCategory.name}</Link>
                </>
            )}
            <ChevronRight className="h-3 w-3" />
            <span className="line-clamp-1 max-w-[50ch] text-white/75">{post.title}</span>
        </nav>
    );
    const pills = (
        <div className="flex flex-wrap gap-2">
            {post.categories.map((c) => (
                <CategoryPill key={c.id} category={c} />
            ))}
        </div>
    );
    const heading = <h1 className="mt-5 break-words font-display text-[32px] leading-[1.06] tracking-tight sm:text-[48px] lg:text-[64px]">{post.title}</h1>;
    const meta = (
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/80">
            {post.authors.length > 0 && (
                <span className="flex items-center gap-2.5">
                    <span className="flex -space-x-2">
                        {post.authors.map((a) => (
                            <Avatar key={a.id} author={a} size={34} />
                        ))}
                    </span>
                    <span>
                        {post.authors.map((a, i) => (
                            <span key={a.id}>
                                {i > 0 && (i === post.authors.length - 1 ? " et " : ", ")}
                                <Link href={`/author/${a.slug}/`} className="font-semibold text-white hover:underline">
                                    {a.name}
                                </Link>
                            </span>
                        ))}
                    </span>
                </span>
            )}
            <span className="flex items-center gap-1.5">
                <Calendar className="h-4 w-4" />
                <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
            </span>
            <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4" />
                {post.readingMinutes} min de lecture
            </span>
            <a href="#commentaires" className="-my-2 flex min-h-11 min-w-11 items-center gap-1.5">
                <MessageCircle className="h-4 w-4" />
                {post.commentCount}
            </a>
        </div>
    );

    return (
        <>
            {!preview && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(postJsonLd(post, comments, social)) }} />}
            {!preview && <ViewCounter postId={post.id} />}

            {studio && <PondaPlayer />}
            {audio.count > 0 && <Script src={VOKYT.playerScript} data-key={VOKYT.publicKey || undefined} strategy="afterInteractive" />}

            {/* ─── Héros d'un épisode Ponda : le studio de l'émission ─── */}
            {studio ? (
                <section className="mt-3 px-2 sm:mt-4 sm:px-4 lg:px-5">
                    <div className="ponda-studio rounded-[26px] sm:rounded-[36px]">
                        <div className="relative mx-auto flex max-w-[1360px] flex-col px-5 pb-12 pt-6 text-white sm:px-8 sm:pb-16 sm:pt-8">
                            <div className="flex items-start justify-between gap-4">
                                {crumbs}
                                <div className="flex shrink-0 items-start gap-4">
                                    {!preview && (
                                        <div className="hidden lg:block">
                                            <AwardBadges postId={post.id} size="lg" />
                                        </div>
                                    )}
                                    <Link href={PONDA.path} aria-label="Tous les épisodes de Ponda Podcast">
                                        {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG, déjà léger */}
                                        <img src={PONDA.logoDark} alt="" {...PONDA.logoSize} className="h-9 w-auto sm:h-11" />
                                    </Link>
                                </div>
                            </div>
                            <div className="mt-14 max-w-[980px] sm:mt-20">
                                {!preview && (
                                    <div className="mb-3 lg:hidden">
                                        <AwardBadges postId={post.id} size="lg" align="start" />
                                    </div>
                                )}
                                <div className="mb-5 flex flex-wrap items-center gap-3">
                                    {(episodeNumber > 0 || info.season) && <span className="ponda-ep">{episodeLabel(info, episodeNumber)}</span>}
                                    <span className="ponda-kicker">{live}</span>
                                </div>
                                {pills}
                                {heading}
                                {info.guests.length > 0 && (
                                    <p className="mt-4 text-[15px] text-white/80 sm:text-base">
                                        Avec{" "}
                                        {info.guests.map((g, i) => (
                                            <span key={i}>
                                                {i > 0 && (i === info.guests.length - 1 ? " et " : ", ")}
                                                <b className="font-semibold text-white">{g.name}</b>
                                                {g.role && <span className="text-white/65"> ({g.role})</span>}
                                            </span>
                                        ))}
                                    </p>
                                )}
                                {meta}
                            </div>
                        </div>
                    </div>
                </section>
            ) : (
                <>
            {/* ─── Héros : image à la une derrière le titre (Pixwell) ─── */}
            {/* Toute la largeur de l'écran (petite marge), le titre aligné sur le contenu */}
            <section className="mt-3 px-2 sm:mt-4 sm:px-4 lg:px-5">
                <div className="relative min-h-[460px] overflow-hidden rounded-[26px] bg-ink sm:min-h-[520px] sm:rounded-[36px] lg:h-[620px]">
                    {img && <Image src={img.url} alt={img.alt} fill fetchPriority="high" loading="eager" sizes="100vw" className="object-cover" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/60 to-ink/25" />
                    <div className="relative mx-auto flex h-full min-h-[460px] max-w-[1360px] flex-col px-5 pb-12 pt-6 text-white sm:min-h-[520px] sm:px-8 sm:pb-16 sm:pt-8 lg:min-h-0">
                        {/* Fil d'Ariane, et les prix de l'article en haut à droite de l'image (grand écran) */}
                        <div className="flex items-start justify-between gap-4">
                            {crumbs}
                            {!preview && (
                                <div className="hidden shrink-0 lg:block">
                                    <AwardBadges postId={post.id} size="lg" />
                                </div>
                            )}
                        </div>
                        <div className="mt-auto max-w-[980px]">
                            {/* Mobile et tablette : les prix au-dessus des rubriques, pour ne pas serrer le fil d'Ariane */}
                            {!preview && (
                                <div className="mb-3 lg:hidden">
                                    <AwardBadges postId={post.id} size="lg" align="start" />
                                </div>
                            )}
                            {pills}
                            {heading}
                            {meta}
                        </div>
                    </div>
                    {img && <CreditBadge image={img} className="!bottom-6 !right-6" />}
                </div>
            </section>
                </>
            )}

            {/* ─── Contenu + widgets ─── */}
            <div className="mx-auto grid max-w-[1360px] gap-12 px-5 pb-16 pt-10 sm:px-8 sm:pt-12 xl:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0">
                    <div className="grid gap-8 lg:grid-cols-[42px_minmax(0,1fr)]">
                        <ShareBar url={url} title={post.title} image={img?.url} />
                        <article className={`wk-counter min-w-0${ponda ? " ponda-article" : ""}`}>
                            {ponda && !studio && (
                                <Link href={PONDA.path} className="ponda-band mb-8 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[22px] border border-ink/15 bg-white px-5 py-4">
                                    {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG, déjà léger */}
                                    <img src={PONDA.logo} alt={PONDA.name} {...PONDA.logoSize} className="h-9 w-auto dark:hidden" />
                                    {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG, déjà léger */}
                                    <img src={PONDA.logoDark} alt={PONDA.name} {...PONDA.logoSize} className="hidden h-9 w-auto dark:block" />
                                    <span className="text-sm text-ink/70">Un épisode de l&apos;émission du blog Workyt.</span>
                                    <span className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold">
                                        Tous les épisodes <ArrowRight className="h-4 w-4" />
                                    </span>
                                </Link>
                            )}
                            {affiliate && (
                                <p className="mb-6 rounded-2xl border border-sun/50 bg-sun/15 px-4 py-3 text-sm text-ink/75">
                                    <b>Transparence :</b> cet article contient des liens sponsorisés. Si tu achètes en passant par eux, Workyt peut toucher une petite commission, sans
                                    surcoût pour toi. Ça aide l&apos;association à rester gratuite.
                                </p>
                            )}
                            {parts.map((p, i) =>
                                "html" in p ? (
                                    <div key={i} className="post-content" dangerouslySetInnerHTML={{ __html: p.html }} />
                                ) : byId.has(p.moduleId) ? (
                                    <ModuleView key={i} module={byId.get(p.moduleId)!} post={post} preview={preview} />
                                ) : null
                            )}
                            <TableZoom />
                            <EmbedLoader />
                            {products.length > 1 && <ProductComparison items={products} />}
                            {atEnd.map((m) => (
                                <ModuleView key={m.id} module={m} post={post} preview={preview} />
                            ))}
                            <Sources items={sources} cited={cited} />

                            {studio && (
                                <div className="ponda-end mt-12">
                                    <div>
                                        <p className="font-display text-[24px] leading-tight sm:text-[26px]">Tu as aimé cet épisode ?</p>
                                        <p className="mt-1 text-[15px] opacity-80">Revois le live en entier ou retrouve tous les épisodes de Ponda Podcast.</p>
                                    </div>
                                    <div className="flex flex-wrap gap-2.5">
                                        <a href="#episode" className="ponda-btn ponda-btn--light">
                                            Revoir le live
                                        </a>
                                        <Link href={PONDA.path} className="ponda-btn">
                                            Tous les épisodes
                                        </Link>
                                    </div>
                                </div>
                            )}

                            {post.tags.length > 0 && (
                                <div className="mt-10 flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-semibold">Étiquettes :</span>
                                    {post.tags.map((t) => (
                                        <Link key={t.id} href={`/tag/${t.slug}/`} className="chip hover:border-ink/30">
                                            #{t.name}
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </article>
                    </div>

                    {!preview && <Reactions postId={post.id} initial={reactions} />}

                    {/* Encadrés auteur */}
                    {post.authors.map((a) => (
                        <div key={a.id} className="mt-12 flex gap-5 rounded-[28px] border border-ink/10 bg-white p-7">
                            <Avatar author={a} size={84} />
                            <div className="min-w-0">
                                <div className="lab text-ink/65">Écrit par</div>
                                <div className="mt-1 font-display text-[28px] leading-none">{a.name}</div>
                                {a.title && <div className="mt-1 text-sm font-semibold text-accentdark">{a.title}</div>}
                                {a.bio && <p className="mt-2 text-[15px] text-ink/65">{a.bio}</p>}
                                <Link href={`/author/${a.slug}/`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold hover:text-accentdark">
                                    Tous ses articles <ArrowRight className="h-4 w-4" />
                                </Link>
                            </div>
                        </div>
                    ))}

                    {/* Rédacteurs invités (coup de cœur externe) */}
                    {post.contributors.length > 0 && (
                        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[24px] border border-ink/10 bg-white px-6 py-4">
                            <span className="lab text-ink/65">Avec la participation de</span>
                            {post.contributors.map((c) => (
                                <Link key={c.id} href={`/author/${c.slug}/`} className="inline-flex items-center gap-2 text-sm font-semibold hover:text-accentdark">
                                    <Avatar author={c} size={30} /> {c.name}
                                </Link>
                            ))}
                        </div>
                    )}

                    {/* Correcteur : la relecture ne se fait pas dans l'ombre */}
                    {post.corrector && (
                        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[24px] border border-ink/10 bg-white px-6 py-4">
                            <span className="lab text-ink/65">Relu et corrigé par</span>
                            {post.corrector.slug ? (
                                <Link href={`/author/${post.corrector.slug}/`} className="inline-flex items-center gap-2 text-sm font-semibold hover:text-accentdark">
                                    <Avatar author={post.corrector} size={30} /> {post.corrector.name}
                                </Link>
                            ) : (
                                <span className="inline-flex items-center gap-2 text-sm font-semibold">
                                    <Avatar author={post.corrector} size={30} /> {post.corrector.name}
                                </span>
                            )}
                        </div>
                    )}

                    {/* Précédent / suivant */}
                    {(previous || next) && (
                        <div className="mt-6 grid gap-4 sm:grid-cols-2">
                            {previous ? <AdjacentLink post={previous} direction="previous" /> : <span />}
                            {next && <AdjacentLink post={next} direction="next" />}
                        </div>
                    )}

                    {/* Commentaires (lot 6) */}
                    {preview ? (
                        <p className="mt-12 rounded-[24px] border border-dashed border-ink/15 bg-white p-5 text-sm text-ink/65">Les commentaires s&apos;afficheront ici une fois l&apos;article publié.</p>
                    ) : (
                        <Comments postId={post.id} slug={post.slug} initial={comments} />
                    )}
                </div>

                <div>
                    <Sidebar />
                    {/* Sous les widgets (sans les cacher) : se colle en haut une fois qu'ils sont passés */}
                    {toc.length > 0 && <TocRail items={toc} readingMinutes={post.readingMinutes} />}
                </div>
            </div>

            {/* ─── Tu aimeras aussi ─── */}
            {related.length > 0 && (
                <section className="border-t border-ink/10 bg-paper2/60 py-14">
                    <div className="mx-auto max-w-[1360px] px-5 sm:px-8">
                        <h2 className="section-title font-display text-[32px]">Tu aimeras aussi</h2>
                        <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                            {related.map((p) => (
                                <PostCard key={p.id} post={p} />
                            ))}
                        </div>
                    </div>
                </section>
            )}
        </>
    );
}

function AdjacentLink({ post, direction }: { post: { slug: string; title: string; featuredImage: { url: string } | null }; direction: "previous" | "next" }) {
    const isNext = direction === "next";
    const thumb = (
        <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-paper2">
            {post.featuredImage && <Image src={post.featuredImage.url} alt="" fill sizes="64px" className="object-cover" />}
        </span>
    );
    return (
        <Link href={`/${post.slug}/`} rel={isNext ? "next" : "prev"} className={`flex items-center gap-4 rounded-[24px] border border-ink/10 bg-white p-4 hover:border-ink/25 ${isNext ? "text-right" : ""}`}>
            {!isNext && thumb}
            <span className="min-w-0 flex-1">
                <span className={`flex items-center gap-1 text-xs font-semibold text-ink/65 ${isNext ? "justify-end" : ""}`}>
                    {!isNext && <ArrowLeft className="h-3.5 w-3.5" />}
                    {isNext ? "Article suivant" : "Article précédent"}
                    {isNext && <ArrowRight className="h-3.5 w-3.5" />}
                </span>
                <span className="mt-1 line-clamp-2 block text-sm font-semibold leading-snug">{post.title}</span>
            </span>
            {isNext && thumb}
        </Link>
    );
}
