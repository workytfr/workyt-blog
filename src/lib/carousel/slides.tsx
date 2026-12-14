import type { CSSProperties, ReactNode } from "react";
import { toSvg } from "workyt-icons";
import { categoryIconName } from "@/lib/categoryIcon";
import { CAROUSEL_SIZE, SIZE_FACTOR, fitSize, parseRuns, plainLength, pointsLayout, slideKey, type CarouselData, type SlideKind } from "./data";

/**
 * Diapositives du carrousel, 1080 × 1350 (4:5, Instagram et LinkedIn), en un
 * seul endroit pour les deux usages :
 * - le serveur les passe à next/og pour les images à télécharger ou à envoyer ;
 * - le studio les affiche telles quelles dans le navigateur (aperçu instantané,
 *   textes modifiables sur la diapositive), sans aller-retour au serveur.
 * D'où des styles en ligne et des <div> en flex partout : c'est ce que le
 * générateur d'images comprend, et le navigateur les rend à l'identique.
 */

export const { width: W, height: H } = CAROUSEL_SIZE;
export const INK = "#1a1512";
export const PAPER = "#fdfaf4";
export const ORANGE = "#ff6a1a";
export const SUN = "#ffb547";
const POSTIT = "#fff3d6";
export const PHOTO_H = 765;
/** Aperçu de l'article sur la dernière page : largeur, hauteur de sa photo */
export const CARD_W = W - 144;
export const CARD_PHOTO_H = 300;

/** Base64 sur le serveur comme dans le navigateur */
const b64 = (s: string) => (typeof Buffer !== "undefined" ? Buffer.from(s, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(s))));
export const svgUrl = (svg: string) => `data:image/svg+xml;base64,${b64(svg)}`;
/** Le renard en trait (logo discret du blog), recoloré */
export const foxUrl = (svg: string, color: string) => svgUrl(svg.replace(/#1d1d1b/gi, color));

const icons = new Map<string, string>();
/** Icône Workyt (workyt-icons) en image, à la couleur voulue */
function icoUrl(name: string, color: string, size: number): string {
    const k = `${name}|${color}|${size}`;
    let u = icons.get(k);
    if (!u) icons.set(k, (u = svgUrl(toSvg(name, { size, color }))));
    return u;
}

function Ico({ name, color, size }: { name: string; color: string; size: number }) {
    // eslint-disable-next-line @next/next/no-img-element -- icône de la diapositive
    return <img src={icoUrl(name, color, size)} width={size} height={size} alt="" style={{ flexShrink: 0 }} />;
}

type Part = { text: string; bold?: boolean; mark?: boolean };
/** Un mot, éventuellement fait de morceaux de styles différents (« s’**organiser**, ») */
type Token = { parts: Part[]; space: boolean };

/** Mots du texte avec leur style. La ponctuation « haute » reste collée au mot (espace insécable). */
function tokens(text: string): Token[] {
    const out: Token[] = [];
    let space = false;
    for (const run of parseRuns(text)) {
        for (const piece of run.text.split(/(\s+)/)) {
            if (!piece) continue;
            if (/^\s+$/.test(piece)) {
                space = true;
                continue;
            }
            const prev = out[out.length - 1];
            const part = { text: piece, bold: run.bold, mark: run.mark };
            const prevText = prev?.parts.map((x) => x.text).join("") ?? "";
            if (prev && !space) prev.parts.push(part);
            else if (prev && (/^[:;!?»]/.test(piece) || prevText.endsWith("«"))) prev.parts.push({ ...part, text: " " + piece });
            else out.push({ parts: [part], space: space && out.length > 0 });
            space = false;
        }
    }
    return out;
}

const HIGHLIGHT = "linear-gradient(180deg, rgba(255,181,71,0) 52%, rgba(255,181,71,0.85) 52%, rgba(255,181,71,0.85) 90%, rgba(255,181,71,0) 90%)";

/**
 * Texte avec **gras** et ==surligné==, mot par mot : le générateur d'images
 * ne coupe pas les lignes au milieu d'un <span>, il coupe entre les mots.
 * markAs « color » : le passage ==…== est en orange plutôt que surligné.
 */
export function Rich({ text, size, markAs = "highlight" }: { text: string; size: number; markAs?: "highlight" | "color" }) {
    const space = Math.round(size * 0.27);
    const list = tokens(text);
    const marked = (t?: Token) => !!t && t.parts.every((x) => x.mark);
    const partStyle = (x: Part): CSSProperties => ({
        ...(x.bold ? { fontWeight: 700 } : {}),
        ...(x.mark && markAs === "color" ? { color: ORANGE } : {}),
        ...(x.mark && markAs === "highlight" ? { backgroundImage: HIGHLIGHT } : {}),
    });
    // Conteneur à lui : un fragment ne serait pas « aplati » dans le parent
    return (
        <div style={{ display: "flex", flexWrap: "wrap", width: "100%" }}>
            {list.map((t, i) => {
                // L'espace suit le mot : en fin de ligne, il ne décale rien
                const next = list[i + 1];
                const style: CSSProperties = { display: "flex" };
                // Entre deux mots surlignés, l'espace est surligné aussi
                if (next?.space && marked(t) && marked(next) && markAs === "highlight") {
                    style.paddingRight = space;
                    style.backgroundImage = HIGHLIGHT;
                } else if (next?.space) style.marginRight = space;
                // Un <div> par mot : les <span> ne passent pas à la ligne dans un conteneur flex
                return (
                    <div key={i} style={style}>
                        {t.parts.map((x, j) => (
                            <span key={j} style={partStyle(x)}>
                                {x.text}
                            </span>
                        ))}
                    </div>
                );
            })}
        </div>
    );
}

/**
 * Un texte de la diapositive. Sur le serveur : <Rich>. Dans le studio : la même
 * chose, mais cliquable pour l'écrire sur place (voir CarouselStudio).
 */
export type TextSlot = (p: { field: string; text: string; size: number; markAs?: "highlight" | "color"; placeholder: string }) => ReactNode;
const plainSlot: TextSlot = ({ text, size, markAs }) => <Rich text={text} size={size} markAs={markAs} />;

function Pager({ index, total, dark }: { index: number; total: number; dark?: boolean }) {
    return (
        <div style={{ position: "absolute", right: 60, bottom: 44, display: "flex", alignItems: "center", gap: 14, fontSize: 28, fontWeight: 700, color: dark ? PAPER : INK }}>
            <span style={{ marginRight: 6 }}>{`${index + 1}/${total}`}</span>
            {Array.from({ length: total }, (_, i) => (
                <div key={i} style={{ width: i === index ? 48 : 16, height: 16, borderRadius: 99, background: i === index ? ORANGE : dark ? "rgba(253,250,244,0.25)" : "rgba(26,21,18,0.16)" }} />
            ))}
        </div>
    );
}

const Handle = ({ dark, text = "@workyt" }: { dark?: boolean; text?: string }) => (
    <div style={{ position: "absolute", left: 60, bottom: 44, display: "flex", fontSize: 28, fontWeight: 600, color: dark ? "rgba(253,250,244,0.6)" : "rgba(26,21,18,0.5)" }}>{text}</div>
);

/** Titre de section : pastille avec l'icône Workyt, puis le mot en capitales */
const Kicker = ({ children, color, icon, dark, font }: { children: ReactNode; color: string; icon: string; dark?: boolean; font: string }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 20, fontFamily: font, fontWeight: 700, fontSize: 38, color, textTransform: "uppercase", letterSpacing: 3 }}>
        <div style={{ width: 72, height: 72, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: dark ? "rgba(253,250,244,0.1)" : `${color}1f` }}>
            <Ico name={icon} color={color} size={42} />
        </div>
        {children}
    </div>
);

/** Couleur de rubrique trop claire pour du texte sur papier : on prend l'orange */
export function readable(hex: string): string {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? ORANGE : hex;
}

const coverTitleSize = (t: string) => (t.length > 90 ? 76 : t.length > 60 ? 88 : 100);

export interface SlideCtx {
    d: CarouselData;
    index: number;
    total: number;
    color: string;
    /** Photo de couverture (haut de page ou pleine page), aperçu de l'article, fond de la fin */
    photo: string | null;
    photoFull: string | null;
    card: string | null;
    avatar: string | null;
    corrAvatar: string | null;
    fox: string;
    foxLight: string;
    /**
     * Dans le navigateur : les photos ne sont pas recadrées d'avance (cadrage
     * par object-position) et le fond (papier, dégradés) est dessiné en CSS.
     * Sur le serveur, sharp s'occupe du fond et des recadrages.
     */
    live?: boolean;
    slot?: TextSlot;
    /** Familles de polices : leurs noms pour next/og, leurs variables CSS (next/font) dans le navigateur */
    fonts?: { display: string; body: string };
}

/** Photo de l'article : recadrée d'avance (serveur) ou cadrée en direct (navigateur, glisser pour recadrer) */
function Photo({ c, src, width, height, style }: { c: SlideCtx; src: string; width: number; height: number; style?: CSSProperties }) {
    const live: CSSProperties = c.live ? { objectFit: "cover", objectPosition: `${c.d.look.focus.x}% ${c.d.look.focus.y}%` } : {};
    // eslint-disable-next-line @next/next/no-img-element -- photo de la diapositive
    return <img src={src} width={width} height={height} alt="" data-wk-photo={c.live ? "" : undefined} draggable={false} style={{ width, height, ...live, ...style }} />;
}

/**
 * Photo de l'auteur·rice, puis celle du correcteur·rice, plus petite (c'est
 * l'article de l'auteur·rice) : les deux entières, côte à côte.
 */
function Faces({ c, size, ring }: { c: SlideCtx; size: number; ring: string }) {
    const faces = [
        c.avatar ? { src: c.avatar, size } : null,
        c.d.corrector && c.corrAvatar ? { src: c.corrAvatar, size: Math.round(size * 0.68) } : null,
    ].filter((f): f is { src: string; size: number } => !!f);
    if (!faces.length) return null;
    return (
        <div style={{ display: "flex", alignItems: "flex-end", flexShrink: 0, gap: Math.round(size * 0.12) }}>
            {faces.map((f, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- photo de profil
                <img key={i} src={f.src} width={f.size} height={f.size} alt="" style={{ width: f.size, height: f.size, objectFit: "cover", borderRadius: 99, border: `${Math.max(3, Math.round(f.size / 16))}px solid ${ring}` }} />
            ))}
        </div>
    );
}

/** Fond dessiné en CSS (navigateur) : le même que celui que sharp compose sur le serveur */
function LiveBackground({ s, c }: { s: SlideKind; c: SlideCtx }) {
    // Derrière tout le contenu : sans cela, un fond positionné passerait devant le texte « dans le flux »
    const fill: CSSProperties = { position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex", zIndex: -1 };
    if (s.kind === "end") {
        return (
            <div style={{ ...fill, background: INK }}>
                {c.photoFull && <Photo c={c} src={c.photoFull} width={W} height={H} style={{ position: "absolute", top: 0, left: 0, opacity: 0.3, filter: "saturate(0.7)" }} />}
                <div style={{ ...fill, backgroundImage: `linear-gradient(180deg, rgba(26,21,18,0.6) 0%, rgba(26,21,18,0.15) 45%, rgba(26,21,18,0.88) 100%), radial-gradient(80% 80% at 100% 100%, ${c.color}73 0%, ${c.color}00 100%)` }} />
            </div>
        );
    }
    if (s.kind === "cover" && c.d.look.cover === "photo-full") return <div style={{ ...fill, background: INK }} />;
    const lined = s.kind === "intro" ? "repeating-linear-gradient(180deg, transparent 0 82px, rgba(110,193,228,0.22) 82px 84px), " : "";
    return (
        <div
            style={{
                ...fill,
                background: PAPER,
                backgroundImage: `radial-gradient(70% 70% at 100% 0%, ${c.color}2b 0%, ${c.color}00 100%), radial-gradient(60% 60% at 0% 100%, ${c.color}1c 0%, rgba(255,181,71,0.06) 55%, rgba(255,181,71,0) 100%), ${lined}linear-gradient(${PAPER}, ${PAPER})`,
            }}
        />
    );
}

export function Slide({ s, c }: { s: SlideKind; c: SlideCtx }) {
    const { d } = c;
    const T = c.slot ?? plainSlot;
    const accent = readable(c.color);
    const f = SIZE_FACTOR[d.look.sizes[slideKey(s)] ?? 0];
    const px = (n: number) => Math.round(n * f);
    const DISPLAY = c.fonts?.display ?? "Funnel Display";
    const root: CSSProperties = { width: W, height: H, display: "flex", flexDirection: "column", position: "relative", overflow: "hidden", fontFamily: c.fonts?.body ?? "Montserrat", ...(c.live ? { isolation: "isolate" } : {}) };
    const bg = c.live ? <LiveBackground s={s} c={c} /> : null;
    const fox = (light?: boolean) => (
        // eslint-disable-next-line @next/next/no-img-element -- logo de la diapositive
        <img src={light ? c.foxLight : c.fox} width={80} height={81} alt="" style={{ position: "absolute", top: 48, right: 48 }} />
    );
    const pill = (onPhoto: boolean) =>
        d.category?.name ? (
            <div style={{ position: "absolute", top: 54, left: 60, display: "flex", alignItems: "center", gap: 18, background: onPhoto ? "rgba(253,250,244,0.93)" : "rgba(26,21,18,0.06)", color: INK, borderRadius: 99, padding: "16px 32px 16px 26px", fontFamily: DISPLAY, fontWeight: 700, fontSize: 32, letterSpacing: 3, textTransform: "uppercase" }}>
                <Ico name={categoryIconName(d.category.slug)} color={c.color} size={40} />
                {d.category.name}
            </div>
        ) : null;

    if (s.kind === "cover") {
        const full = d.look.cover === "photo-full" && !!c.photoFull;
        const size = px(coverTitleSize(d.title));
        const byline = (dark: boolean) => (
            <div style={{ marginTop: 40, display: "flex", alignItems: "center", gap: 22 }}>
                <Faces c={c} size={84} ring={dark ? PAPER : "#fff"} />
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {d.author?.name && <span style={{ fontSize: 32, fontWeight: 700 }}>{`Par ${d.author.name}`}</span>}
                    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 27, fontWeight: 600, color: dark ? "rgba(253,250,244,0.75)" : "rgba(26,21,18,0.6)" }}>
                        {d.corrector?.name && <span>{`Corrigé par ${d.corrector.name}`}</span>}
                        {d.corrector?.name && <div style={{ width: 7, height: 7, borderRadius: 99, background: dark ? "rgba(253,250,244,0.4)" : "rgba(26,21,18,0.3)" }} />}
                        <Ico name="horloge" color={dark ? SUN : accent} size={30} />
                        {`${d.readingMinutes} min de lecture`}
                    </div>
                </div>
            </div>
        );
        const title = (
            <div style={{ width: W - 132, display: "flex", flexWrap: "wrap", fontFamily: DISPLAY, fontWeight: 700, fontSize: size, lineHeight: 1.04, letterSpacing: -1 }}>
                <T field="title" text={d.title} size={size} placeholder="Titre de l'article" />
            </div>
        );

        if (full) {
            // Photo pleine page, texte clair en bas sur un voile d'encre
            return (
                <div style={{ ...root, color: PAPER }}>
                    {bg}
                    <Photo c={c} src={c.photoFull!} width={W} height={H} style={{ position: "absolute", top: 0, left: 0 }} />
                    <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex", backgroundImage: "linear-gradient(180deg, rgba(26,21,18,0.25) 0%, rgba(26,21,18,0) 28%, rgba(26,21,18,0.55) 55%, rgba(26,21,18,0.94) 100%)" }} />
                    {fox(true)}
                    {pill(true)}
                    <div data-wk-guard="" style={{ position: "absolute", left: 66, right: 66, bottom: 170, display: "flex", flexDirection: "column" }}>
                        {title}
                        {byline(true)}
                    </div>
                    <div style={{ position: "absolute", right: 60, bottom: 104, display: "flex", fontSize: 32, fontWeight: 700, color: SUN }}>Glisse →</div>
                    <Handle dark text="@workyt · blog.workyt.fr" />
                </div>
            );
        }

        return (
            <div style={{ ...root, color: INK }}>
                {bg}
                {c.photo && (
                    <div style={{ position: "absolute", top: 0, left: 0, width: W, height: PHOTO_H, display: "flex" }}>
                        <Photo c={c} src={c.photo} width={W} height={PHOTO_H} />
                        <div style={{ position: "absolute", top: 0, left: 0, width: W, height: PHOTO_H, display: "flex", backgroundImage: "linear-gradient(180deg, rgba(253,250,244,0) 58%, rgba(253,250,244,0.92) 100%)" }} />
                    </div>
                )}
                {fox(!!c.photo)}
                {pill(!!c.photo)}
                <div data-wk-guard="" style={{ position: "absolute", left: 66, right: 66, top: c.photo ? PHOTO_H - 60 : 300, display: "flex", flexDirection: "column" }}>
                    {title}
                    {byline(false)}
                </div>
                <div style={{ position: "absolute", right: 60, bottom: 104, display: "flex", fontSize: 32, fontWeight: 700, color: accent }}>Glisse →</div>
                <Handle text="@workyt · blog.workyt.fr" />
            </div>
        );
    }

    if (s.kind === "intro" || s.kind === "free") {
        const free = s.kind === "free" ? d.free.find((x) => x.id === s.id) : null;
        if (s.kind === "free" && !free) return <div style={root} />;
        const heading = px(fitSize(plainLength(free ? free.heading : d.intro.heading), [[28, 100], [50, 88]], 74));
        const body = px(fitSize(plainLength(d.intro.text), [[150, 48], [260, 44]], 40));
        const text = px(fitSize(plainLength(free?.text ?? ""), [[130, 50], [230, 45]], 40));
        return (
            <div style={{ ...root, color: INK, padding: "92px 72px" }}>
                {bg}
                {free && (
                    // Grande icône en filigrane : la page a du relief sans rien ajouter à lire
                    <div style={{ position: "absolute", right: -70, top: 150, display: "flex", opacity: 0.07, transform: "rotate(-10deg)" }}>
                        <Ico name={free.icon} color={accent} size={460} />
                    </div>
                )}
                {fox()}
                <Kicker font={DISPLAY} color={accent} icon={free ? free.icon : "revelation"}>
                    {free ? <T field={`free.${free.id}.kicker`} text={free.kicker} size={38} placeholder="Titre de section" /> : "L'essentiel"}
                </Kicker>
                {free ? (
                    // Diapositive libre : une fiche, l'accroche en grand puis le texte sur une carte, centrées dans la page
                    <div data-wk-guard="" style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", paddingBottom: 90 }}>
                        <div style={{ width: W - 144 - 40, display: "flex", flexWrap: "wrap", fontFamily: DISPLAY, fontWeight: 700, fontSize: heading, lineHeight: 1.04, letterSpacing: -1 }}>
                            <T field={`free.${free.id}.heading`} text={free.heading} size={heading} placeholder="Ton accroche" />
                        </div>
                        <div style={{ marginTop: 56, width: W - 144, display: "flex", background: "rgba(255,255,255,0.78)", border: "2px solid rgba(26,21,18,0.07)", borderRadius: 36, overflow: "hidden", boxShadow: "0 14px 0 rgba(26,21,18,0.04)" }}>
                            <div style={{ width: 14, flexShrink: 0, display: "flex", background: accent }} />
                            <div style={{ width: W - 144 - 14 - 104, margin: "50px 52px 54px 38px", display: "flex", flexWrap: "wrap", fontSize: text, lineHeight: 1.5, fontWeight: 500 }}>
                                <T field={`free.${free.id}.text`} text={free.text} size={text} placeholder="Écris ton texte ici" />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div style={{ width: W - 144 - 80, display: "flex", flexWrap: "wrap", marginTop: 18, fontFamily: DISPLAY, fontWeight: 700, fontSize: heading, lineHeight: 1.04, letterSpacing: -1 }}>
                        <T field="intro.heading" text={d.intro.heading} size={heading} placeholder="Ton accroche" />
                    </div>
                )}
                {!free && (
                    <div data-wk-guard="" style={{ marginTop: 84, display: "flex", flexDirection: "column", alignItems: "center", transform: "rotate(-1.2deg)" }}>
                        <div style={{ width: 180, height: 42, background: "rgba(255,181,71,0.6)", marginBottom: -20, transform: "rotate(2deg)", display: "flex" }} />
                        <div style={{ width: W - 144, background: POSTIT, borderRadius: 10, padding: "62px 50px 54px", display: "flex", flexWrap: "wrap", fontSize: body, lineHeight: 1.55, fontWeight: 500, boxShadow: "0 12px 0 rgba(26,21,18,0.05)" }}>
                            <T field="intro.text" text={d.intro.text} size={body} placeholder="Le résumé de l'article" />
                        </div>
                    </div>
                )}
                <Handle />
                <Pager index={c.index} total={c.total} />
            </div>
        );
    }

    if (s.kind === "points") {
        const { size, cards, withQuote, withTags } = pointsLayout(d, s);
        const points = d.points.slice(s.from, s.to).map((text, i) => ({ text, n: s.from + i + 1, i: s.from + i }));
        const tags = d.tags.filter((t) => t.trim());
        return (
            <div style={{ ...root, color: INK, padding: "92px 72px" }}>
                {bg}
                {fox()}
                <Kicker font={DISPLAY} color={accent} icon="memo">
                    {s.parts > 1 && s.part > 1 ? "À retenir (suite)" : "À retenir"}
                </Kicker>
                {/* Sans l'encadré des mots-clés, le contenu se centre dans la page : pas de grand vide en bas */}
                <div data-wk-guard="" style={withTags ? { display: "flex", flexDirection: "column", marginTop: 56 } : { flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", paddingBottom: 90 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: cards ? 30 : 60 }}>
                    {points.map((p) =>
                        cards ? (
                            <div key={p.n} style={{ display: "flex", gap: 30, alignItems: "flex-start", background: "rgba(255,255,255,0.72)", border: "2px solid rgba(26,21,18,0.07)", borderRadius: 32, padding: "30px 36px" }}>
                                <div style={{ width: 76, height: 76, flexShrink: 0, borderRadius: 24, display: "flex", alignItems: "center", justifyContent: "center", background: accent, color: "#fff", fontFamily: DISPLAY, fontWeight: 700, fontSize: 44 }}>{String(p.n)}</div>
                                <div style={{ width: W - 144 - 72 - 76 - 30, display: "flex", flexWrap: "wrap", fontSize: size, lineHeight: 1.5, fontWeight: 500 }}>
                                    <T field={`points.${p.i}`} text={p.text} size={size} placeholder="Un point à retenir" />
                                </div>
                            </div>
                        ) : (
                            <div key={p.n} style={{ display: "flex", gap: 42, alignItems: "flex-start" }}>
                                <div style={{ width: 110, flexShrink: 0, display: "flex", fontFamily: DISPLAY, fontWeight: 700, fontSize: Math.round(size * 3.3), lineHeight: 0.85, color: accent, textShadow: "7px 7px 0 rgba(255,181,71,0.45)" }}>{String(p.n)}</div>
                                <div style={{ width: W - 144 - 110 - 42, display: "flex", flexWrap: "wrap", fontSize: size, lineHeight: 1.5, fontWeight: 500 }}>
                                    <T field={`points.${p.i}`} text={p.text} size={size} placeholder="Un point à retenir" />
                                </div>
                            </div>
                        )
                    )}
                </div>
                {withQuote && (
                    <div style={{ marginTop: 76, display: "flex", flexDirection: "column" }}>
                        <div style={{ borderLeft: `12px solid ${accent}`, paddingLeft: 42, fontFamily: DISPLAY, fontWeight: 600, fontSize: 56, lineHeight: 1.22, display: "flex", flexWrap: "wrap" }}>
                            <T field="quote" text={`« ${d.quote.trim()} »`} size={56} placeholder="Une citation" />
                        </div>
                        <div style={{ marginTop: 22, marginLeft: 54, display: "flex", fontSize: 30, fontWeight: 600, color: "rgba(26,21,18,0.55)" }}>— extrait de l&apos;article</div>
                    </div>
                )}
                </div>
                {withTags && (
                    <div data-wk-limit="" style={{ position: "absolute", left: 72, right: 72, bottom: 124, display: "flex", flexDirection: "column", background: "rgba(255,255,255,0.6)", border: "2px solid rgba(26,21,18,0.08)", borderRadius: 32, padding: "30px 34px 36px" }}>
                        <Kicker font={DISPLAY} color={accent} icon="surligneur">
                            Mots-clés
                        </Kicker>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 24 }}>
                            {tags.map((t) => (
                                <div key={t} style={{ display: "flex", fontSize: 28, fontWeight: 700, borderRadius: 99, padding: "12px 26px", background: `${c.color}1f`, color: INK }}>
                                    {t}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                <Handle />
                <Pager index={c.index} total={c.total} />
            </div>
        );
    }

    // Dernière page : « la suite sur le blog », avec l'aperçu de l'article tel qu'on le verra sur le site
    const titleSize = d.title.length > 70 ? 40 : 46;
    const big = px(76);
    return (
        <div style={{ ...root, color: PAPER, padding: "92px 72px" }}>
            {bg}
            {fox(true)}
            <Kicker font={DISPLAY} color={SUN} icon="blog" dark>
                La suite sur le blog
            </Kicker>
            <div data-wk-guard="" style={{ width: W - 144 - 80, marginTop: 26, display: "flex", flexWrap: "wrap", fontFamily: DISPLAY, fontWeight: 700, fontSize: big, lineHeight: 1.04, letterSpacing: -1 }}>
                <Rich text="L'article complet t'attend sur ==blog.workyt.fr==" size={big} markAs="color" />
            </div>

            {/* Aperçu de l'article : fenêtre du navigateur, photo, rubrique, titre */}
            <div style={{ marginTop: 44, width: CARD_W, display: "flex", flexDirection: "column", background: PAPER, color: INK, borderRadius: 34, overflow: "hidden", boxShadow: "0 30px 60px rgba(0,0,0,0.35)", transform: "rotate(-1.5deg)" }}>
                <div style={{ height: 62, display: "flex", alignItems: "center", gap: 12, padding: "0 26px", background: "#f1ebe0" }}>
                    {["#e5484d", SUN, "#7ed957"].map((dot) => (
                        <div key={dot} style={{ width: 16, height: 16, borderRadius: 99, background: dot }} />
                    ))}
                    <div style={{ marginLeft: 16, flex: 1, height: 38, borderRadius: 99, background: PAPER, display: "flex", alignItems: "center", padding: "0 22px", fontSize: 22, fontWeight: 600, color: "rgba(26,21,18,0.55)", overflow: "hidden", whiteSpace: "nowrap" }}>{d.url}</div>
                </div>
                {c.card && <Photo c={c} src={c.card} width={CARD_W} height={CARD_PHOTO_H} />}
                <div style={{ display: "flex", flexDirection: "column", padding: "30px 40px 36px" }}>
                    {d.category?.name && (
                        <div style={{ display: "flex" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, borderRadius: 99, padding: "8px 20px 8px 14px", background: `${c.color}24`, color: accent, fontSize: 22, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2 }}>
                                <Ico name={categoryIconName(d.category.slug)} color={accent} size={28} />
                                {d.category.name}
                            </div>
                        </div>
                    )}
                    <div style={{ marginTop: 18, width: CARD_W - 80, display: "flex", flexWrap: "wrap", fontFamily: DISPLAY, fontWeight: 700, fontSize: titleSize, lineHeight: 1.12 }}>
                        <Rich text={d.title.replace(/\*\*|==/g, "")} size={titleSize} />
                    </div>
                    <div style={{ marginTop: 16, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14, fontSize: 24, fontWeight: 600, color: "rgba(26,21,18,0.6)" }}>
                        <Faces c={c} size={46} ring={PAPER} />
                        {d.author?.name && <span>{d.corrector?.name ? `${d.author.name} & ${d.corrector.name}` : d.author.name}</span>}
                        <Ico name="horloge" color="#8c847c" size={26} />
                        <span>{`${d.readingMinutes} min`}</span>
                        {d.tags.slice(0, 2).map((t) => (
                            <span key={t} style={{ color: accent }}>{`#${t.replace(/\s+/g, "")}`}</span>
                        ))}
                    </div>
                </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 28, marginTop: 40 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14, background: ORANGE, color: "#fff", borderRadius: 99, padding: "26px 46px", fontSize: 36, fontWeight: 700 }}>
                    <Ico name="lecture" color="#fff" size={40} />
                    Lire l&apos;article
                </div>
                <span style={{ fontSize: 30, fontWeight: 600, color: "rgba(253,250,244,0.75)" }}>lien en bio</span>
            </div>
            <Handle dark />
            <Pager index={c.index} total={c.total} dark />
        </div>
    );
}
