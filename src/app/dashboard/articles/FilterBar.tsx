"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export interface FilterOptions {
    view: string;
    values: { statut: string; auteur: string; rubrique: string; seo: string };
    statuses: { value: string; label: string }[];
    authors: { value: string; label: string }[];
    categories: { value: string; label: string }[];
}

/**
 * Filtres de la liste des articles : appliqués dès qu'on change une valeur
 * (plus de bouton « Filtrer »), sans recharger la page ni remonter en haut.
 * L'adresse ne garde que les filtres choisis. Sans JavaScript, le formulaire
 * reste un simple GET avec son bouton.
 */
export default function FilterBar({ view, values, statuses, authors, categories }: FilterOptions) {
    const router = useRouter();
    const [pending, start] = useTransition();
    const base = view === "afaire" ? "/dashboard/articles/" : `/dashboard/articles/?vue=${view}`;

    // Valeurs affichées : celles de l'adresse (onglet, lien d'une rubrique du menu…), et le choix en cours tout de suite
    const fromUrl = JSON.stringify(values);
    const [synced, setSynced] = useState(fromUrl);
    const [v, setV] = useState(values);
    if (synced !== fromUrl) {
        setSynced(fromUrl);
        setV(values);
    }
    const go = (next: FilterOptions["values"]) => {
        setV(next);
        const q = new URLSearchParams();
        if (view !== "afaire") q.set("vue", view);
        for (const [k, val] of Object.entries(next)) if (val) q.set(k, val);
        const s = q.toString();
        start(() => router.replace(`/dashboard/articles/${s ? `?${s}` : ""}`, { scroll: false }));
    };
    const set = (k: keyof FilterOptions["values"]) => (e: { target: { value: string } }) => go({ ...v, [k]: e.target.value });
    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        go(v);
    };

    const select = "h-10 rounded-full border border-ink/10 bg-white pl-3.5 pr-8 text-sm outline-none transition-colors focus:border-accent";
    return (
        <form className="mt-6 flex flex-wrap items-center gap-2" action="/dashboard/articles/" onSubmit={onSubmit}>
            {view !== "afaire" && <input type="hidden" name="vue" value={view} />}
            <select name="statut" value={v.statut} onChange={set("statut")} className={select} aria-label="Statut">
                <option value="">Tous les statuts</option>
                {statuses.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
            <select name="auteur" value={v.auteur} onChange={set("auteur")} className={select} aria-label="Auteur">
                <option value="">Tous les auteurs</option>
                {authors.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
            <select name="rubrique" value={v.rubrique} onChange={set("rubrique")} className={select} aria-label="Rubrique">
                <option value="">Toutes les rubriques</option>
                {categories.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
            <label className="inline-flex h-10 cursor-pointer select-none items-center gap-2 rounded-full border border-ink/10 bg-white px-3.5 text-sm">
                <input type="checkbox" name="seo" value="faible" checked={v.seo === "faible"} onChange={(e) => go({ ...v, seo: e.target.checked ? "faible" : "" })} className="accent-[#ff6a1a]" /> Score SEO &lt; 60
            </label>
            <noscript>
                <button className="btn-ink h-10 px-4 text-sm">Filtrer</button>
            </noscript>
            {/* Place réservée : l'indicateur n'écarte pas le lien « Effacer » quand il apparaît */}
            <span className="grid h-10 w-6 place-items-center" aria-live="polite">
                {pending && <Loader2 className="h-4 w-4 animate-spin text-ink/45" aria-label="Chargement" />}
            </span>
            {!!(v.statut || v.auteur || v.rubrique || v.seo) && (
                <Link href={base} replace scroll={false} onClick={() => setV({ statut: "", auteur: "", rubrique: "", seo: "" })} className="text-sm font-semibold text-ink/55 underline underline-offset-4 hover:text-ink">
                    Effacer les filtres
                </Link>
            )}
        </form>
    );
}
