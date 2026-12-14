"use client";

import { useState } from "react";
import CorrectionPlaceIcon from "@/components/CorrectionPlaceIcon";
import { CORRECTION_PLACE_LABELS, type CorrectionPlace } from "@/lib/correction";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, GalleryHorizontal, Loader2, MessageSquare, RotateCcw, Trash2 } from "lucide-react";
import { STATUS_LABELS } from "@/editor/types";
import { SeoGauge } from "@/editor/ui/SeoAssistant";
import { formatDate, formatTime, relativeDate } from "@/lib/format";

export interface ArticleRow {
    id: string;
    title: string;
    status: string;
    thumb: string | null;
    categories: { name: string; color: string }[];
    authors: string[];
    /** Correcteur et lieu de la correction (Google Docs, Discord…) */
    corrector: { name: string; via: CorrectionPlace | null } | null;
    scheduledAt: string | null;
    suggestions: number;
    seo: number | null;
    updatedAt: string;
    here: { name: string; editing: boolean }[];
}

/** Tableau des articles avec sélection et actions groupées (corbeille, restauration) */
/** canCarousel : lien vers le carrousel Instagram / LinkedIn (Rédacteur en chef et Admin) */
export default function ArticlesTable({ rows, view, empty, canPurge = false, canCarousel = false }: { rows: ArticleRow[]; view: string; empty: string; canPurge?: boolean; canCarousel?: boolean }) {
    const router = useRouter();
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [busy, setBusy] = useState(false);
    const [report, setReport] = useState<string | null>(null);
    const all = rows.length > 0 && selected.size === rows.length;
    const toggle = (id: string) =>
        setSelected((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });

    const bulk = async (action: "trash" | "restore") => {
        if (action === "trash" && !window.confirm(`Mettre ${selected.size} article${selected.size > 1 ? "s" : ""} à la corbeille ?`)) return;
        setBusy(true);
        setReport(null);
        let ok = 0;
        const refused: string[] = [];
        for (const id of selected) {
            const j = await fetch(`/api/posts/${id}/workflow/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) })
                .then((r) => r.json())
                .catch(() => ({ success: false }));
            if (j.success) ok++;
            else refused.push(rows.find((r) => r.id === id)?.title ?? id);
        }
        setBusy(false);
        setSelected(new Set());
        setReport(`${ok} article${ok > 1 ? "s" : ""} ${action === "trash" ? "mis à la corbeille" : "restauré" + (ok > 1 ? "s" : "")}.${refused.length ? ` Pas possible pour : ${refused.join(", ")} (statut ou droits).` : ""}`);
        router.refresh();
    };

    // Suppression définitive (Admin, depuis la corbeille) : irréversible, double confirmation
    const purge = async () => {
        const n = selected.size;
        const titles = rows.filter((r) => selected.has(r.id)).map((r) => `« ${r.title || "Sans titre"} »`);
        if (!window.confirm(`Supprimer définitivement ${n} article${n > 1 ? "s" : ""} ?\n\n${titles.slice(0, 5).join("\n")}${n > 5 ? "\n…" : ""}\n\nLe texte, les versions, les commentaires et les réactions seront effacés. C'est irréversible.`)) return;
        if (window.prompt(`Pour confirmer, écris SUPPRIMER`)?.trim().toUpperCase() !== "SUPPRIMER") return;
        setBusy(true);
        setReport(null);
        let ok = 0;
        const refused: string[] = [];
        for (const id of selected) {
            const j = await fetch(`/api/posts/${id}/`, { method: "DELETE" })
                .then((r) => r.json())
                .catch(() => ({ success: false }));
            if (j.success) ok++;
            else refused.push(rows.find((r) => r.id === id)?.title ?? id);
        }
        setBusy(false);
        setSelected(new Set());
        setReport(`${ok} article${ok > 1 ? "s" : ""} supprimé${ok > 1 ? "s" : ""} définitivement.${refused.length ? ` Pas possible pour : ${refused.join(", ")}.` : ""}`);
        router.refresh();
    };

    return (
        <>
            {/* Actions groupées : barre flottante en bas de l'écran (la liste ne bouge pas quand on coche) */}
            {(selected.size > 0 || report) && (
                <div role="status" className="wk-bulkbar fixed bottom-6 left-1/2 z-40 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-2xl bg-ink px-5 py-3 text-sm text-white shadow-[0_12px_40px_rgb(26_21_18/0.28)]">
                    {selected.size > 0 ? (
                        <>
                            <b>
                                {selected.size} sélectionné{selected.size > 1 ? "s" : ""}
                            </b>
                            {view === "corbeille" ? (
                                <>
                                    <button type="button" disabled={busy} onClick={() => bulk("restore")} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-semibold hover:bg-white/20">
                                        <RotateCcw className="h-4 w-4" /> Restaurer
                                    </button>
                                    {canPurge && (
                                        <button type="button" disabled={busy} onClick={() => void purge()} className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 font-semibold hover:bg-red-700">
                                            <Trash2 className="h-4 w-4" /> Supprimer définitivement
                                        </button>
                                    )}
                                </>
                            ) : (
                                <button type="button" disabled={busy} onClick={() => bulk("trash")} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-semibold hover:bg-red-500/80">
                                    <Trash2 className="h-4 w-4" /> Mettre à la corbeille
                                </button>
                            )}
                            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                            <button type="button" onClick={() => setSelected(new Set())} className="ml-2 text-white/60 underline">
                                Désélectionner
                            </button>
                        </>
                    ) : (
                        <>
                            <span>{report}</span>
                            <button type="button" onClick={() => setReport(null)} className="ml-2 text-white/60 underline">
                                Fermer
                            </button>
                        </>
                    )}
                </div>
            )}
            <div className="mt-4 overflow-clip rounded-[24px] border border-ink/10 bg-white">
                {rows.length === 0 ? (
                    <p className="p-12 text-center text-ink/55">{empty}</p>
                ) : (
                    <table className="w-full text-sm">
                        <thead className="text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-ink/50 [&_th]:sticky [&_th]:top-16 [&_th]:z-10 [&_th]:bg-paper [&_th]:align-middle [&_th]:shadow-[inset_0_-1px_0_rgb(26_21_18/0.06)]">
                            <tr>
                                <th className="w-10 py-3 pl-5">
                                    <input
                                        type="checkbox"
                                        checked={all}
                                        ref={(el) => {
                                            // Une partie seulement cochée : case « à moitié »
                                            if (el) el.indeterminate = selected.size > 0 && !all;
                                        }}
                                        onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))}
                                        className="block accent-[#ff6a1a]"
                                        aria-label="Tout sélectionner"
                                    />
                                </th>
                                <th className="px-4 py-3">Article</th>
                                <th className="w-[170px] px-4 py-3">Statut</th>
                                <th className="w-16 px-2 py-3 text-center">SEO</th>
                                <th className="px-4 py-3">Auteurs</th>
                                <th className="px-4 py-3">Modifié</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((p) => {
                                const st = STATUS_LABELS[p.status] ?? STATUS_LABELS.draft;
                                return (
                                    <tr
                                        key={p.id}
                                        onClick={(e) => {
                                            if ((e.target as HTMLElement).closest("a, button, input, label")) return;
                                            // Ctrl / Cmd + clic : nouvel onglet, comme un lien
                                            if (e.metaKey || e.ctrlKey) window.open(`/dashboard/articles/${p.id}/`, "_blank");
                                            else router.push(`/dashboard/articles/${p.id}/`);
                                        }}
                                        className={`cursor-pointer border-t border-ink/5 ${selected.has(p.id) ? "bg-accent/[0.06]" : "[@media(hover:hover)]:hover:bg-paper"}`}
                                    >
                                        <td className="py-3.5 pl-5 align-middle">
                                            <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} className="block accent-[#ff6a1a]" aria-label={`Sélectionner ${p.title}`} />
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center gap-3">
                                                <span className="h-11 w-16 shrink-0 overflow-hidden rounded-xl bg-paper2">
                                                    {/* eslint-disable-next-line @next/next/no-img-element -- vignette */}
                                                    {p.thumb && <img src={p.thumb} alt="" className="h-full w-full object-cover" />}
                                                </span>
                                                <div className="min-w-0">
                                                    <Link href={`/dashboard/articles/${p.id}/`} className="font-semibold text-ink transition-colors hover:text-accentdark">
                                                        {p.title}
                                                    </Link>
                                                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink/50">
                                                        {p.categories.map((c) => (
                                                            <span key={c.name} className="inline-flex items-center gap-1">
                                                                <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                                                                {c.name}
                                                            </span>
                                                        ))}
                                                        {canCarousel && p.status !== "trash" && (
                                                            <Link href={`/dashboard/articles/${p.id}/carrousel/`} title="Préparer le carrousel Instagram / LinkedIn" className="inline-flex items-center gap-1 rounded-full border border-ink/10 px-2 py-px font-semibold text-ink/55 transition-colors hover:border-ink/25 hover:text-ink">
                                                                <GalleryHorizontal className="h-3 w-3" /> Carrousel
                                                            </Link>
                                                        )}
                                                        {p.here.length > 0 && (
                                                            <span className="inline-flex items-center gap-1 font-semibold text-accentdark">
                                                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                                                                {p.here.map((h) => `${h.name}${h.editing ? " modifie" : " regarde"}`).join(", ")}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex flex-col items-start gap-1">
                                                <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${st.className}`}>{st.label}</span>
                                                {p.corrector && (
                                                    <span className="flex max-w-[150px] items-center gap-1 text-[11px] text-ink/50" title={`${p.status === "in_correction" ? "En correction par" : "Corrigé par"} ${p.corrector.name}${p.corrector.via ? ` (${CORRECTION_PLACE_LABELS[p.corrector.via]})` : ""}`}>
                                                        {p.corrector.via && <CorrectionPlaceIcon place={p.corrector.via} className="h-3 w-3 shrink-0" />}
                                                        <span className="truncate">
                                                            {p.status === "in_correction" ? "par" : "corrigé par"} {p.corrector.name}
                                                        </span>
                                                    </span>
                                                )}
                                                {p.scheduledAt && (
                                                    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-ink/50">
                                                        <CalendarClock className="h-3 w-3 shrink-0" />
                                                        {new Date(p.scheduledAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                                                    </span>
                                                )}
                                                {p.suggestions > 0 && (
                                                    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-ink/50">
                                                        <MessageSquare className="h-3 w-3 shrink-0" /> {p.suggestions} suggestion{p.suggestions > 1 ? "s" : ""}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-2">
                                            {/* Même jauge que dans l'éditeur */}
                                            <span className="flex justify-center">{p.seo === null ? <span className="text-xs text-ink/35">—</span> : <SeoGauge score={p.seo} size={34} />}</span>
                                        </td>
                                        <td className="px-4 text-ink/70">{p.authors.join(", ")}</td>
                                        <td className="whitespace-nowrap px-4 text-ink/55">
                                            <time dateTime={p.updatedAt} title={`${formatDate(p.updatedAt)} à ${formatTime(p.updatedAt)}`}>
                                                {relativeDate(p.updatedAt)}
                                            </time>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </>
    );
}
