"use client";

import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { toSvg } from "workyt-icons";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Check, ChevronLeft, ChevronRight, Download, FileText, ImageDown, Loader2, Move, Plus, RotateCcw, Send, Trash2, X } from "lucide-react";
import { FREE_ICONS, MAX_FREE, MAX_POINTS, middleOrder, slideAdvice, slideKey, slidesOf, type Advice, type CarouselData, type FreeIcon, type SlideKind, type TextSize } from "@/lib/carousel/data";
import { H, Rich, Slide, W, foxUrl, svgUrl, type SlideCtx, type TextSlot } from "@/lib/carousel/slides";
import BufferPanel from "./BufferPanel";

const input = "w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm outline-none focus:border-accent";
const INK = "#1a1512";
const PAPER = "#fdfaf4";
/** Les polices du site (next/font) : les mêmes que celles des images exportées */
const FONTS = { display: "var(--font-funnel-display), 'Funnel Display', sans-serif", body: "var(--font-montserrat), Montserrat, sans-serif" };

function slideName(d: CarouselData, s: SlideKind): string {
    if (s.kind === "free") return d.free.find((f) => f.id === s.id)?.kicker.replace(/\*\*|==/g, "").trim() || "Diapo libre";
    return { cover: "Couverture", intro: "L'essentiel", points: "À retenir", end: "Fin" }[s.kind];
}

/* ——— Textes de la diapositive : lecture et écriture par chemin (« points.2 », « free.ab12.text ») ——— */

const LIMITS: Record<string, number> = { title: 160, "intro.heading": 90, "intro.text": 420, points: 220, quote: 140, kicker: 30, heading: 90, text: 420 };

function getField(d: CarouselData, field: string): string {
    const [a, b, c] = field.split(".");
    if (a === "title") return d.title;
    if (a === "quote") return d.quote;
    if (a === "intro") return b === "heading" ? d.intro.heading : d.intro.text;
    if (a === "points") return d.points[Number(b)] ?? "";
    const f = d.free.find((x) => x.id === b);
    return f ? f[c as "kicker" | "heading" | "text"] : "";
}

function setField(d: CarouselData, field: string, v: string): CarouselData {
    const [a, b, c] = field.split(".");
    if (a === "title") return { ...d, title: v };
    if (a === "quote") return { ...d, quote: v };
    if (a === "intro") return { ...d, intro: { ...d.intro, [b]: v } };
    if (a === "points") return { ...d, points: d.points.map((p, i) => (i === Number(b) ? v : p)) };
    return { ...d, free: d.free.map((f) => (f.id === b ? { ...f, [c]: v } : f)) };
}

/** Identifiant d'une diapositive libre : 8 caractères [a-z0-9] */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");

const limitOf = (field: string) => LIMITS[field] ?? LIMITS[field.split(".")[0]] ?? LIMITS[field.split(".")[2]] ?? 200;

/**
 * Texte écrit sur la diapositive même : même police, même taille, même place.
 * Les marques **gras** et ==surligné== restent visibles pendant qu'on écrit.
 */
function EditArea({ value, max, onChange, onDone }: { value: string; max: number; onChange: (v: string) => void; onDone: () => void }) {
    const ref = useRef<HTMLTextAreaElement>(null);
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${el.scrollHeight}px`;
    }, [value]);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        el.setSelectionRange(el.value.length, el.value.length);
    }, []);
    return (
        <textarea
            ref={ref}
            value={value}
            maxLength={max}
            rows={1}
            spellCheck
            onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
            onBlur={onDone}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") {
                    e.preventDefault();
                    e.currentTarget.blur();
                }
            }}
            className="wk-slot-edit"
            style={{ width: "100%", resize: "none", overflow: "hidden", padding: 0, margin: 0, border: 0, background: "transparent", font: "inherit", lineHeight: "inherit", letterSpacing: "inherit", textTransform: "inherit", color: "inherit" }}
        />
    );
}

/* ——— Rendu d'une diapositive dans la page, à l'échelle ——— */

type Media = { fox: string; foxLight: string };

function ctxOf(d: CarouselData, s: SlideKind, index: number, total: number, media: Media, slot?: TextSlot): SlideCtx {
    return {
        d,
        index,
        total,
        color: d.category?.color || "#ff6a1a",
        photo: d.image,
        photoFull: d.image,
        card: d.image,
        avatar: d.author?.avatar ?? null,
        corrAvatar: d.corrector?.avatar ?? null,
        fox: media.fox,
        foxLight: media.foxLight,
        live: true,
        slot,
        fonts: FONTS,
    };
}

/**
 * Une diapositive vérifiée : un bloc de texte sort-il de la page, ou passe-t-il
 * sous l'encadré des mots-clés ? Mesuré sur le rendu réel, à chaque changement.
 */
function overflowsIn(root: HTMLElement, kind: SlideKind["kind"]): boolean {
    const r = root.getBoundingClientRect();
    if (!r.width) return false;
    const k = r.width / W;
    const floor = kind === "cover" ? H - 150 : H - 100;
    const limits = [...root.querySelectorAll<HTMLElement>("[data-wk-limit]")].map((el) => el.getBoundingClientRect());
    for (const g of root.querySelectorAll<HTMLElement>("[data-wk-guard]")) {
        const gr = g.getBoundingClientRect();
        for (const child of g.children) {
            const b = child.getBoundingClientRect();
            if ((b.bottom - r.top) / k > floor || b.top < gr.top - 2 * k) return true;
            if (limits.some((l) => b.bottom > l.top + 2 && b.top < l.bottom && b.right > l.left && b.left < l.right)) return true;
        }
    }
    return false;
}

/** Mise à l'échelle : la diapositive garde sa taille réelle (1080 × 1350), réduite à la largeur de son cadre */
function Scaled({ children, className, onScale }: { children: ReactNode; className?: string; onScale?: (k: number) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    const [k, setK] = useState(0);
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setK(e.contentRect.width / W));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    useEffect(() => {
        if (k) onScale?.(k);
    }, [k, onScale]);
    return (
        <div ref={ref} className={`relative aspect-[4/5] w-full overflow-hidden ${className ?? ""}`}>
            {k > 0 && <div style={{ width: W, height: H, transform: `scale(${k})`, transformOrigin: "0 0" }}>{children}</div>}
        </div>
    );
}

/** Vignette : rendue d'après la version « différée » des textes, pour que la frappe reste fluide */
const Thumb = memo(function Thumb({ d, s, index, total, media, onOverflow }: { d: CarouselData; s: SlideKind; index: number; total: number; media: Media; onOverflow: (i: number, v: boolean) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    const measure = useCallback(() => {
        const el = ref.current?.querySelector<HTMLElement>("[data-wk-root]");
        if (el) onOverflow(index, overflowsIn(el, s.kind));
    }, [index, s.kind, onOverflow]);
    useLayoutEffect(measure);
    // Les polices changent la longueur des lignes : on mesure encore une fois qu'elles sont là
    useEffect(() => {
        document.fonts?.ready.then(measure);
    }, [measure]);
    return (
        <div ref={ref} className="pointer-events-none">
            <Scaled>
                <div data-wk-root="">
                    <Slide s={s} c={ctxOf(d, s, index, total, media)} />
                </div>
            </Scaled>
        </div>
    );
});

function IconImg({ name, color, size }: { name: string; color: string; size: number }) {
    // eslint-disable-next-line @next/next/no-img-element -- icône Workyt
    return <img src={svgUrl(toSvg(name, { size, color }))} width={size} height={size} alt="" />;
}

const ADVICE_STYLE: Record<Advice["level"], { cls: string; label: string }> = {
    empty: { cls: "bg-amber-50 text-amber-800 ring-amber-200", label: "Un peu vide" },
    ok: { cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", label: "Bien dosé" },
    full: { cls: "bg-red-50 text-red-700 ring-red-200", label: "Trop chargé" },
};

/**
 * Studio du carrousel Instagram / LinkedIn d'un article. Tout se fait sur la
 * diapositive : on clique sur un texte pour l'écrire, on glisse la photo pour
 * la recadrer, on glisse les vignettes pour changer l'ordre. L'aperçu est
 * dessiné par le navigateur (aucun aller-retour au serveur pendant qu'on écrit) ;
 * les images téléchargées ou envoyées à Buffer sont générées par le serveur à
 * partir des mêmes diapositives.
 */
export default function CarouselStudio({ postId, initial }: { postId: string; initial: CarouselData }) {
    const storageKey = `carrousel:${postId}`;
    const [data, setData] = useState<CarouselData>(initial);
    const [selected, setSelected] = useState(0);
    const [editing, setEditing] = useState<string | null>(null);
    const [busy, setBusy] = useState<"zip" | "pdf" | "one" | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [bufferOpen, setBufferOpen] = useState(false);
    const [media, setMedia] = useState<Media>({ fox: "", foxLight: "" });
    const [overflow, setOverflow] = useState<boolean[]>([]);
    const [drag, setDrag] = useState<{ key: string; over: number | null } | null>(null);
    const [scale, setScale] = useState(0.5);
    const loaded = useRef(false);

    // Retouches déjà faites sur cet article (ce navigateur). La photo, la rubrique et les photos de profil viennent toujours de l'article.
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const saved = localStorage.getItem(storageKey);
                if (saved) {
                    const s = JSON.parse(saved) as Partial<CarouselData>;
                    setData({
                        ...initial,
                        ...s,
                        free: s.free ?? [],
                        order: s.order ?? [],
                        look: { ...initial.look, ...s.look },
                        image: initial.image,
                        category: initial.category,
                        author: initial.author && s.author ? { ...initial.author, name: s.author.name, title: s.author.title } : initial.author,
                        corrector: initial.corrector && s.corrector !== undefined ? (s.corrector ? { ...initial.corrector, name: s.corrector.name } : null) : initial.corrector,
                    });
                }
            } catch {}
            loaded.current = true;
        });
        return () => clearTimeout(t);
    }, [storageKey, initial]);

    // Enregistré un instant après la dernière retouche
    useEffect(() => {
        if (!loaded.current) return;
        const t = setTimeout(() => localStorage.setItem(storageKey, JSON.stringify(data)), 400);
        return () => clearTimeout(t);
    }, [data, storageKey]);

    // Le renard du blog, chargé une fois
    useEffect(() => {
        let alive = true;
        fetch("/renard-trait.svg")
            .then((r) => r.text())
            .then((svg) => alive && setMedia({ fox: foxUrl(svg, INK), foxLight: foxUrl(svg, PAPER) }))
            .catch(() => {});
        return () => {
            alive = false;
        };
    }, []);

    const slides = useMemo(() => slidesOf(data), [data]);
    const sel = Math.min(selected, slides.length - 1);
    const current = slides[sel];
    const currentKey = slideKey(current);
    const middle = useMemo(() => middleOrder(data), [data]);
    const deferred = useDeferredValue(data);
    const thumbSlides = useMemo(() => slidesOf(deferred), [deferred]);

    const onOverflow = useCallback((i: number, v: boolean) => setOverflow((o) => (o[i] === v ? o : Object.assign([...o], { [i]: v }))), []);
    const overflowing = overflow.slice(0, thumbSlides.length).map((v, i) => (v ? i + 1 : 0)).filter(Boolean);

    // ← / → pour passer d'une diapositive à l'autre (hors des champs de texte)
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const el = e.target as HTMLElement | null;
            if (el?.closest("input, textarea, select, [contenteditable]") || e.altKey || e.ctrlKey || e.metaKey) return;
            if (e.key === "ArrowRight") setSelected((i) => Math.min(i + 1, slides.length - 1));
            if (e.key === "ArrowLeft") setSelected((i) => Math.max(i - 1, 0));
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [slides.length]);

    const set = (patch: Partial<CarouselData>) => setData((d) => ({ ...d, ...patch }));
    const setLook = (patch: Partial<CarouselData["look"]>) => setData((d) => ({ ...d, look: { ...d.look, ...patch } }));
    const setSize = (key: string, v: TextSize) =>
        setData((d) => {
            const sizes = { ...d.look.sizes };
            if (v) sizes[key] = v;
            else delete sizes[key];
            return { ...d, look: { ...d.look, sizes } };
        });
    const goTo = (d: CarouselData, key: string) => setSelected(Math.max(0, slidesOf(d).findIndex((s) => slideKey(s) === key)));

    /** Change la place d'une diapositive du milieu (la couverture et la fin ne bougent pas) */
    const moveTo = (key: string, at: number) => {
        const next = middle.filter((k) => k !== key);
        next.splice(Math.max(0, Math.min(at, next.length)), 0, key);
        const d = { ...data, order: next };
        setData(d);
        goTo(d, key);
    };

    const addFree = () => {
        if (data.free.length >= MAX_FREE) return;
        const id = newId();
        const at = middle.indexOf(currentKey);
        const order = [...middle];
        order.splice(at < 0 ? order.length : at + 1, 0, `free:${id}`);
        const d: CarouselData = { ...data, order, free: [...data.free, { id, kicker: "Le savais-tu ?", heading: "", text: "", icon: "quiz" }] };
        setData(d);
        goTo(d, `free:${id}`);
        setEditing(`free.${id}.heading`);
    };

    const removeFree = (id: string) => {
        if (!window.confirm("Retirer cette diapositive ?")) return;
        setData((d) => ({ ...d, free: d.free.filter((f) => f.id !== id), order: d.order.filter((k) => k !== `free:${id}`) }));
        setSelected((i) => Math.max(0, i - 1));
    };

    const movePoint = (i: number, dir: -1 | 1) =>
        setData((d) => {
            const j = i + dir;
            if (j < 0 || j >= d.points.length) return d;
            const points = [...d.points];
            [points[i], points[j]] = [points[j], points[i]];
            return { ...d, points };
        });

    // Texte sur la diapositive : affiché, ou en cours d'écriture
    const slot: TextSlot = ({ field, text, size, markAs, placeholder }) => {
        if (editing === field) return <EditArea value={getField(data, field)} max={limitOf(field)} onChange={(v) => setData((d) => setField(d, field, v))} onDone={() => setEditing((e) => (e === field ? null : e))} />;
        const empty = !getField(data, field).trim();
        return (
            <div
                role="button"
                tabIndex={0}
                aria-label={`Modifier : ${placeholder}`}
                className="wk-slot"
                style={{ display: "flex", width: "100%" }}
                onClick={() => setEditing(field)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") {
                        e.preventDefault();
                        setEditing(field);
                    }
                }}
            >
                {empty ? (
                    <div style={{ display: "flex", opacity: 0.35 }}>
                        <Rich text={placeholder} size={size} />
                    </div>
                ) : (
                    <Rich text={text} size={size} markAs={markAs} />
                )}
            </div>
        );
    };

    // Recadrage : on glisse la photo. Pendant le geste, seules les images bougent (pas de rendu React) ; le cadrage est gardé au lâcher.
    const stage = useRef<HTMLDivElement>(null);
    const photoAt = (x: number, y: number) => {
        const els = document.elementsFromPoint(x, y);
        if (els.some((el) => el.closest(".wk-slot, .wk-slot-edit"))) return null;
        return (els.find((el) => el instanceof HTMLImageElement && el.hasAttribute("data-wk-photo")) as HTMLImageElement | undefined) ?? null;
    };
    const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0 || editing) return;
        const img = photoAt(e.clientX, e.clientY);
        if (!img || !img.naturalWidth) return;
        e.preventDefault();
        const root = e.currentTarget;
        try {
            root.setPointerCapture(e.pointerId);
        } catch {}
        const bw = img.width;
        const bh = img.height;
        const s = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
        const ox = img.naturalWidth * s - bw;
        const oy = img.naturalHeight * s - bh;
        const start = { x: e.clientX, y: e.clientY, fx: data.look.focus.x, fy: data.look.focus.y };
        const photos = [...root.querySelectorAll<HTMLImageElement>("[data-wk-photo]")];
        let focus = { x: start.fx, y: start.fy };
        root.style.cursor = "grabbing";
        const move = (ev: PointerEvent) => {
            const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10));
            focus = {
                x: ox > 1 ? clamp(start.fx - ((ev.clientX - start.x) / scale / ox) * 100) : start.fx,
                y: oy > 1 ? clamp(start.fy - ((ev.clientY - start.y) / scale / oy) * 100) : start.fy,
            };
            for (const p of photos) p.style.objectPosition = `${focus.x}% ${focus.y}%`;
        };
        const up = () => {
            root.removeEventListener("pointermove", move);
            root.removeEventListener("pointerup", up);
            root.removeEventListener("pointercancel", up);
            root.style.cursor = "";
            setLook({ focus });
        };
        root.addEventListener("pointermove", move);
        root.addEventListener("pointerup", up);
        root.addEventListener("pointercancel", up);
    };
    const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.buttons || editing) return;
        const want = photoAt(e.clientX, e.clientY) ? "grab" : "";
        if (e.currentTarget.style.cursor !== want) e.currentTarget.style.cursor = want;
    };

    const confirmOverflow = () => !overflowing.length || window.confirm(`Attention : du texte dépasse sur la diapositive ${overflowing.join(", ")}. Exporter quand même ?`);

    /** La diapositive affichée, seule, en PNG (générée par le serveur, comme l'export complet) */
    const downloadOne = async () => {
        setBusy("one");
        setError(null);
        try {
            const r = await fetch(`/api/posts/${postId}/carousel/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data, format: "png", slide: sel }) });
            if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || "Image impossible à générer.");
            const url = URL.createObjectURL(await r.blob());
            Object.assign(document.createElement("a"), { href: url, download: `carrousel-${String(sel + 1).padStart(2, "0")}.png` }).click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Image impossible à générer.");
        } finally {
            setBusy(null);
        }
    };

    const download = async (format: "zip" | "pdf") => {
        if (!confirmOverflow()) return;
        setBusy(format);
        setError(null);
        try {
            const r = await fetch(`/api/posts/${postId}/carousel/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data, format }) });
            if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || "Téléchargement impossible.");
            const name = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || `carrousel.${format}`;
            const url = URL.createObjectURL(await r.blob());
            Object.assign(document.createElement("a"), { href: url, download: name }).click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Téléchargement impossible.");
        } finally {
            setBusy(null);
        }
    };

    const reset = () => {
        if (!window.confirm("Reprendre tous les textes depuis l'article ? Tes retouches seront perdues.")) return;
        localStorage.removeItem(storageKey);
        setData(initial);
        setSelected(0);
    };

    const advice: Advice = overflow[sel] ? { level: "full", tip: "Du texte dépasse de la page : raccourcis-le ou passe en taille A−." } : slideAdvice(data, current);
    const size = data.look.sizes[currentKey] ?? 0;
    const midIndex = middle.indexOf(currentKey);
    const free = current.kind === "free" ? data.free.find((f) => f.id === current.id) : null;
    const hasPhoto = !!data.image && (current.kind === "cover" || current.kind === "end");

    return (
        <main className="min-w-0 flex-1 px-6 py-8 lg:px-10">
            <div className="mx-auto max-w-7xl">
                <Link href={`/dashboard/articles/${postId}/`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink/55 hover:text-accentdark">
                    <ArrowLeft className="h-4 w-4" /> Retour à l&apos;article
                </Link>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <div className="min-w-0">
                        <p className="eyebrow">Réseaux sociaux</p>
                        <h1 className="mt-1 font-display text-4xl">Carrousel Instagram &amp; LinkedIn</h1>
                        <p className="mt-2 max-w-2xl text-sm text-ink/60">Clique sur un texte pour l&apos;écrire, glisse la photo pour la recadrer, glisse les vignettes pour changer l&apos;ordre. **gras** et ==surligné== comme dans l&apos;éditeur.</p>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                        <button type="button" onClick={reset} className="btn-ghost px-4 py-2.5 text-sm">
                            <RotateCcw className="h-4 w-4" /> Reprendre depuis l&apos;article
                        </button>
                        <button type="button" onClick={() => download("pdf")} disabled={!!busy} className="btn-ink px-4 py-2.5 text-sm disabled:opacity-60">
                            {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} PDF (LinkedIn)
                        </button>
                        <button type="button" onClick={() => download("zip")} disabled={!!busy} className="btn-ink px-4 py-2.5 text-sm disabled:opacity-60">
                            {busy === "zip" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Images PNG (Instagram)
                        </button>
                        <button type="button" onClick={() => setBufferOpen((o) => !o)} aria-expanded={bufferOpen} className="btn-orange px-4 py-2.5 text-sm">
                            <Send className="h-4 w-4" /> Envoyer à Buffer
                        </button>
                    </div>
                </div>
                {bufferOpen && (
                    <section className="wk-reveal mt-6 rounded-[24px] border border-accent/30 bg-white p-6">
                        <div className="mb-4 flex items-start justify-between gap-4">
                            <div>
                                <h2 className="font-display text-2xl">Envoyer à Buffer</h2>
                                <p className="mt-1 text-sm text-ink/55">Les diapositives telles qu&apos;affichées ci-dessous, avec une légende par réseau.</p>
                            </div>
                            <button type="button" onClick={() => setBufferOpen(false)} className="grid h-8 w-8 place-items-center rounded-full hover:bg-paper2" aria-label="Fermer">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        {overflowing.length > 0 && (
                            <p className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700">
                                <AlertTriangle className="h-4 w-4 shrink-0" /> Du texte dépasse sur la diapositive {overflowing.join(", ")} : corrige-la avant d&apos;envoyer.
                            </p>
                        )}
                        <BufferPanel postId={postId} data={data} />
                    </section>
                )}
                {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700">{error}</p>}

                <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="min-w-0">
                        {/* Réglages de la diapositive choisie : toujours dans la grille Workyt */}
                        <div className="mx-auto mb-3 flex max-w-[560px] flex-wrap items-center gap-2">
                            {current.kind === "cover" && (
                                <Segmented
                                    label="Mise en page"
                                    value={data.look.cover}
                                    onChange={(v) => setLook({ cover: v })}
                                    options={[
                                        { value: "photo-top", label: "Photo en haut" },
                                        { value: "photo-full", label: "Pleine page", disabled: !data.image },
                                    ]}
                                />
                            )}
                            {current.kind === "points" && (
                                <Segmented
                                    label="Mise en page"
                                    value={data.look.points}
                                    onChange={(v) => setLook({ points: v })}
                                    options={[
                                        { value: "list", label: "Liste" },
                                        { value: "cards", label: "Cartes" },
                                    ]}
                                />
                            )}
                            {current.kind !== "end" && (
                                <Segmented
                                    label="Taille du texte"
                                    value={String(size)}
                                    onChange={(v) => setSize(currentKey, Number(v) as TextSize)}
                                    options={[
                                        { value: "-1", label: "A−" },
                                        { value: "0", label: "A" },
                                        { value: "1", label: "A+" },
                                    ]}
                                />
                            )}
                            {midIndex >= 0 && (
                                <div className="ml-auto flex items-center gap-1">
                                    <ToolButton label="Avancer d'une place" onClick={() => moveTo(currentKey, midIndex - 1)} disabled={midIndex === 0}>
                                        <ChevronLeft className="h-4 w-4" />
                                    </ToolButton>
                                    <ToolButton label="Reculer d'une place" onClick={() => moveTo(currentKey, midIndex + 1)} disabled={midIndex === middle.length - 1}>
                                        <ChevronRight className="h-4 w-4" />
                                    </ToolButton>
                                    {free && (
                                        <ToolButton label="Retirer cette diapositive" onClick={() => removeFree(free.id)}>
                                            <Trash2 className="h-4 w-4" />
                                        </ToolButton>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Diapositive choisie, en grand et modifiable */}
                        <div className="mx-auto flex max-w-[640px] items-center gap-3">
                            <button type="button" onClick={() => setSelected(Math.max(sel - 1, 0))} disabled={sel === 0} className="wk-press grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-ink/70 shadow-sm ring-1 ring-ink/10 disabled:opacity-30" aria-label="Diapositive précédente">
                                <ChevronLeft className="h-5 w-5" />
                            </button>
                            <div ref={stage} onPointerDown={onStagePointerDown} onPointerMove={onStagePointerMove} className="min-w-0 flex-1 touch-pan-y select-none">
                                <Scaled className="rounded-2xl bg-paper2 shadow-[0_10px_30px_rgba(26,21,18,0.15)]" onScale={setScale}>
                                    {media.fox && <Slide s={current} c={ctxOf(data, current, sel, slides.length, media, slot)} />}
                                </Scaled>
                            </div>
                            <button type="button" onClick={() => setSelected(Math.min(sel + 1, slides.length - 1))} disabled={sel >= slides.length - 1} className="wk-press grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-ink/70 shadow-sm ring-1 ring-ink/10 disabled:opacity-30" aria-label="Diapositive suivante">
                                <ChevronRight className="h-5 w-5" />
                            </button>
                        </div>

                        {/* Conseil : ni trop vide, ni trop chargé */}
                        <div className="mx-auto mt-3 flex max-w-[560px] flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs">
                            {advice.tip && (
                                <p role="status" className={`flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left ring-1 ${ADVICE_STYLE[advice.level].cls}`}>
                                    {advice.level === "ok" ? <Check className="mt-px h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />}
                                    <span>
                                        <strong className="font-bold">{ADVICE_STYLE[advice.level].label}</strong> — {advice.tip}
                                    </span>
                                </p>
                            )}
                            {hasPhoto && (
                                <span className="inline-flex items-center gap-1 text-ink/50">
                                    <Move className="h-3.5 w-3.5" /> Glisse la photo pour la recadrer
                                </span>
                            )}
                            <button type="button" onClick={downloadOne} disabled={!!busy} className="inline-flex items-center gap-1 font-semibold text-ink/60 hover:text-accentdark disabled:opacity-40">
                                {busy === "one" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageDown className="h-3.5 w-3.5" />} Cette image seule
                            </button>
                        </div>

                        {/* Toutes les diapositives : glisser pour changer l'ordre */}
                        <div className="mt-6 flex flex-wrap justify-center gap-3" onDragEnd={() => setDrag(null)}>
                            {thumbSlides.map((s, i) => {
                                const key = slideKey(s);
                                const movable = s.kind !== "cover" && s.kind !== "end";
                                const at = middle.indexOf(key);
                                const first = movable && thumbSlides.findIndex((x) => slideKey(x) === key) === i;
                                return (
                                    <div key={`${key}-${i}`} className="relative">
                                        {drag && drag.over === at && first && drag.key !== key && <span className="absolute -left-2 top-0 h-full w-1 rounded-full bg-accent" />}
                                        <button
                                            type="button"
                                            draggable={movable}
                                            onDragStart={(e) => {
                                                e.dataTransfer.effectAllowed = "move";
                                                setDrag({ key, over: null });
                                            }}
                                            onDragOver={(e) => {
                                                if (!drag || !movable) return;
                                                e.preventDefault();
                                                const r = e.currentTarget.getBoundingClientRect();
                                                const after = e.clientX > r.left + r.width / 2;
                                                const over = at + (after ? 1 : 0);
                                                if (drag.over !== over) setDrag({ ...drag, over });
                                            }}
                                            onDrop={(e) => {
                                                e.preventDefault();
                                                if (drag?.over != null) {
                                                    const from = middle.indexOf(drag.key);
                                                    moveTo(drag.key, drag.over > from ? drag.over - 1 : drag.over);
                                                }
                                                setDrag(null);
                                            }}
                                            onClick={() => setSelected(i)}
                                            aria-current={i === sel ? "true" : undefined}
                                            title={movable ? "Glisse pour changer l'ordre" : undefined}
                                            className={`wk-press block w-[104px] overflow-hidden rounded-xl bg-paper2 text-left ring-offset-2 transition-[opacity,box-shadow] duration-150 ${movable ? "cursor-grab active:cursor-grabbing" : ""} ${drag?.key === key ? "opacity-40" : ""} ${i === sel ? "ring-[3px] ring-accent" : "opacity-80 [@media(hover:hover)]:hover:opacity-100"}`}
                                        >
                                            {media.fox ? <Thumb d={deferred} s={s} index={i} total={thumbSlides.length} media={media} onOverflow={onOverflow} /> : <span className="block aspect-[4/5]" />}
                                            <span className="flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold">
                                                {overflow[i] && <AlertTriangle className="h-3 w-3 shrink-0 text-red-600" aria-label="Texte qui dépasse" />}
                                                <span className="truncate">
                                                    {i + 1}. {slideName(deferred, s)}
                                                </span>
                                            </span>
                                        </button>
                                        {drag && first && at === middle.length - 1 && drag.over === middle.length && drag.key !== key && <span className="absolute -right-2 top-0 h-full w-1 rounded-full bg-accent" />}
                                    </div>
                                );
                            })}
                            {data.free.length < MAX_FREE && (
                                <button type="button" onClick={addFree} className="wk-press grid w-[104px] place-items-center rounded-xl border-2 border-dashed border-ink/15 text-xs font-semibold text-ink/55 [@media(hover:hover)]:hover:border-accent [@media(hover:hover)]:hover:text-accentdark">
                                    <span className="flex flex-col items-center gap-1.5">
                                        <Plus className="h-5 w-5" /> Diapositive
                                    </span>
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Panneau : ce qui ne s'écrit pas sur la diapositive, et les textes en version longue */}
                    <aside className="widget h-fit space-y-4">
                        <h2 className="font-display text-xl">
                            Diapositive {sel + 1} — {slideName(data, current)}
                        </h2>
                        {current.kind === "cover" && (
                            <>
                                <Field label="Titre" count={data.title.length} max={160}>
                                    <textarea value={data.title} onChange={(e) => set({ title: e.target.value })} rows={3} maxLength={160} className={input} />
                                </Field>
                                <Field label="Auteur·rice">
                                    <input value={data.author?.name ?? ""} onChange={(e) => data.author && set({ author: { ...data.author, name: e.target.value } })} disabled={!data.author} className={input} />
                                </Field>
                                <Field label="Correcteur·rice" hint={initial.corrector ? "Sa photo vient de son profil. Vide = pas affiché·e." : "Aucun correcteur crédité sur l'article."}>
                                    <input value={data.corrector?.name ?? ""} onChange={(e) => initial.corrector && set({ corrector: { avatar: initial.corrector.avatar, name: e.target.value } })} disabled={!initial.corrector} maxLength={60} className={input} />
                                </Field>
                                <Field label="Temps de lecture (min)">
                                    <input type="number" min={1} max={120} value={data.readingMinutes} onChange={(e) => set({ readingMinutes: Number(e.target.value) || 1 })} className={input} />
                                </Field>
                            </>
                        )}
                        {current.kind === "intro" && (
                            <>
                                <Field label="Accroche" count={data.intro.heading.length} max={90}>
                                    <input value={data.intro.heading} onChange={(e) => set({ intro: { ...data.intro, heading: e.target.value } })} maxLength={90} className={input} />
                                </Field>
                                <Field label="Résumé (post-it)" hint="Vide = pas de diapositive « L'essentiel »." count={data.intro.text.length} max={420}>
                                    <textarea value={data.intro.text} onChange={(e) => set({ intro: { ...data.intro, text: e.target.value } })} rows={7} maxLength={420} className={input} />
                                </Field>
                            </>
                        )}
                        {current.kind === "points" && (
                            <>
                                {data.points.map((p, i) => (
                                    <Field key={i} label={`Point ${i + 1}`} count={p.length} max={220}>
                                        <div className="flex gap-2">
                                            <textarea value={p} onChange={(e) => setData((d) => setField(d, `points.${i}`, e.target.value))} rows={3} maxLength={220} className={input} />
                                            <div className="flex flex-col">
                                                <ToolButton small label={`Monter le point ${i + 1}`} onClick={() => movePoint(i, -1)} disabled={i === 0}>
                                                    <ArrowUp className="h-3.5 w-3.5" />
                                                </ToolButton>
                                                <ToolButton small label={`Descendre le point ${i + 1}`} onClick={() => movePoint(i, 1)} disabled={i === data.points.length - 1}>
                                                    <ArrowDown className="h-3.5 w-3.5" />
                                                </ToolButton>
                                                <ToolButton small label={`Retirer le point ${i + 1}`} onClick={() => set({ points: data.points.filter((_, j) => j !== i) })}>
                                                    <X className="h-3.5 w-3.5" />
                                                </ToolButton>
                                            </div>
                                        </div>
                                    </Field>
                                ))}
                                {data.points.length < MAX_POINTS && (
                                    <button type="button" onClick={() => set({ points: [...data.points, ""] })} className="btn-ghost px-3 py-1.5 text-xs">
                                        <Plus className="h-3.5 w-3.5" /> Ajouter un point
                                    </button>
                                )}
                                <Field label="Mots-clés" hint="Séparés par des virgules (8 au plus). Encadré sous les derniers points s'il reste de la place.">
                                    <input value={data.tags.join(", ")} onChange={(e) => set({ tags: e.target.value.split(",").map((t) => t.trimStart()).slice(0, 8) })} className={input} />
                                </Field>
                                <Field label="Citation" hint="Sous le dernier point, s'il reste de la place. Vide = pas de citation." count={data.quote.length} max={140}>
                                    <textarea value={data.quote} onChange={(e) => set({ quote: e.target.value })} rows={2} maxLength={140} className={input} />
                                </Field>
                            </>
                        )}
                        {free && (
                            <>
                                <Field label="Titre de section" count={free.kicker.length} max={30}>
                                    <input value={free.kicker} onChange={(e) => setData((d) => setField(d, `free.${free.id}.kicker`, e.target.value))} maxLength={30} className={input} />
                                </Field>
                                <div>
                                    <span className="text-xs font-bold text-ink/60">Icône</span>
                                    <div className="mt-1 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Icône">
                                        {(Object.keys(FREE_ICONS) as FreeIcon[]).map((ic) => (
                                            <button
                                                key={ic}
                                                type="button"
                                                role="radio"
                                                aria-checked={free.icon === ic}
                                                title={FREE_ICONS[ic]}
                                                onClick={() => setData((d) => ({ ...d, free: d.free.map((f) => (f.id === free.id ? { ...f, icon: ic } : f)) }))}
                                                className={`wk-press grid h-11 place-items-center rounded-xl ring-1 ${free.icon === ic ? "bg-accent/10 ring-2 ring-accent" : "bg-white ring-ink/10 [@media(hover:hover)]:hover:ring-ink/25"}`}
                                            >
                                                <IconImg name={ic} color={free.icon === ic ? "#ff6a1a" : INK} size={22} />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <Field label="Accroche" count={free.heading.length} max={90}>
                                    <input value={free.heading} onChange={(e) => setData((d) => setField(d, `free.${free.id}.heading`, e.target.value))} maxLength={90} className={input} />
                                </Field>
                                <Field label="Texte" count={free.text.length} max={420}>
                                    <textarea value={free.text} onChange={(e) => setData((d) => setField(d, `free.${free.id}.text`, e.target.value))} rows={6} maxLength={420} className={input} />
                                </Field>
                            </>
                        )}
                        {current.kind === "end" && (
                            <>
                                <Field label="Mots-clés" hint="Séparés par des virgules (8 au plus).">
                                    <input value={data.tags.join(", ")} onChange={(e) => set({ tags: e.target.value.split(",").map((t) => t.trimStart()).slice(0, 8) })} className={input} />
                                </Field>
                                <Field label="Adresse affichée">
                                    <input value={data.url} onChange={(e) => set({ url: e.target.value })} maxLength={90} className={input} />
                                </Field>
                            </>
                        )}
                        {data.points.length === 0 && (
                            <button type="button" onClick={() => set({ points: [""] })} className="btn-ghost px-3 py-1.5 text-xs">
                                <Plus className="h-3.5 w-3.5" /> Ajouter des points « À retenir »
                            </button>
                        )}
                    </aside>
                </div>
            </div>
        </main>
    );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
    return (
        <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-paper2 p-1 ring-1 ring-ink/10">
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={value === o.value}
                    disabled={o.disabled}
                    onClick={() => onChange(o.value)}
                    className={`wk-press rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-35 ${value === o.value ? "bg-white text-ink shadow-sm" : "text-ink/55 [@media(hover:hover)]:hover:text-ink"}`}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

function ToolButton({ label, onClick, disabled, small, children }: { label: string; onClick: () => void; disabled?: boolean; small?: boolean; children: ReactNode }) {
    return (
        <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={`wk-press grid place-items-center rounded-lg text-ink/55 disabled:opacity-30 [@media(hover:hover)]:hover:bg-paper2 [@media(hover:hover)]:hover:text-ink ${small ? "h-7 w-7" : "h-8 w-8"}`}>
            {children}
        </button>
    );
}

function Field({ label, hint, count, max, children }: { label: string; hint?: string; count?: number; max?: number; children: ReactNode }) {
    return (
        <label className="block">
            <span className="flex items-baseline justify-between gap-2 text-xs font-bold text-ink/60">
                {label}
                {max !== undefined && count !== undefined && <span className={`font-semibold tabular-nums ${count > max * 0.9 ? "text-accentdark" : "text-ink/35"}`}>{`${count}/${max}`}</span>}
            </span>
            <div className="mt-1">{children}</div>
            {hint && <span className="mt-1 block text-[11px] text-ink/45">{hint}</span>}
        </label>
    );
}
