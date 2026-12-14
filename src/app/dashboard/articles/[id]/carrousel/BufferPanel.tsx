"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, ExternalLink, Loader2, RotateCcw, Send } from "lucide-react";
import { defaultCaption, type CarouselData } from "@/lib/carousel/data";

type Service = "instagram" | "linkedin";
type Channel = { id: string; name: string; service: Service; avatar: string };
type Mode = "draft" | "queue" | "schedule";

const LABEL: Record<Service, string> = { instagram: "Instagram", linkedin: "LinkedIn" };
/** Longueur maximale d'une légende */
const MAX: Record<Service, number> = { instagram: 2200, linkedin: 3000 };
const input = "w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm outline-none focus:border-accent";

/** Date et heure locales au format d'un champ datetime-local, dans une heure par défaut */
function soon(): string {
    const d = new Date(Date.now() + 60 * 60_000);
    d.setMinutes(0, 0, 0);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Envoi du carrousel à Buffer : un compte ou les deux, une légende par
 * réseau (proposée depuis les textes du carrousel, retouchable), et le moment.
 * Par défaut en brouillon : on relit dans Buffer avant que ça parte.
 */
export default function BufferPanel({ postId, data }: { postId: string; data: CarouselData }) {
    const [state, setState] = useState<{ configured: boolean; channels: Channel[] } | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [picked, setPicked] = useState<string[]>([]);
    const [captions, setCaptions] = useState<Partial<Record<Service, string>>>({});
    const [mode, setMode] = useState<Mode>("draft");
    const [dueAt, setDueAt] = useState(soon);
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

    useEffect(() => {
        let alive = true;
        fetch(`/api/posts/${postId}/carousel/buffer/`)
            .then((r) => r.json())
            .then((j) => {
                if (!alive) return;
                if (!j.success) return setLoadError(j.error || "Buffer ne répond pas.");
                setState(j.data);
                setPicked((j.data.channels as Channel[]).map((c) => c.id));
            })
            .catch(() => alive && setLoadError("Buffer ne répond pas."));
        return () => {
            alive = false;
        };
    }, [postId]);

    const caption = (s: Service) => captions[s] ?? defaultCaption(data, s);
    const chosen = state?.channels.filter((c) => picked.includes(c.id)) ?? [];
    const services = [...new Set(chosen.map((c) => c.service))];

    const send = async () => {
        setSending(true);
        setResult(null);
        try {
            const r = await fetch(`/api/posts/${postId}/carousel/buffer/`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ data, mode, dueAt: mode === "schedule" ? new Date(dueAt).toISOString() : undefined, posts: chosen.map((c) => ({ channelId: c.id, text: caption(c.service) })) }),
            });
            const j = await r.json().catch(() => null);
            if (!j?.success) throw new Error(j?.error || "Envoi impossible.");
            const where = chosen.map((c) => LABEL[c.service]).join(" et ");
            setResult({
                ok: true,
                text:
                    mode === "draft"
                        ? `Brouillon créé sur ${where} : relis-le dans Buffer, puis programme-le.`
                        : mode === "queue"
                          ? `Ajouté à la file d'attente ${where}.`
                          : `Programmé sur ${where} le ${new Date(dueAt).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" })}.`,
            });
        } catch (e) {
            setResult({ ok: false, text: e instanceof Error ? e.message : "Envoi impossible." });
        } finally {
            setSending(false);
        }
    };

    if (loadError) return <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{loadError}</p>;
    if (!state)
        return (
            <p className="flex items-center gap-2 rounded-2xl bg-paper2 px-4 py-3 text-sm text-ink/60">
                <Loader2 className="h-4 w-4 animate-spin" /> Connexion à Buffer…
            </p>
        );
    if (!state.configured)
        return (
            <p className="rounded-2xl border border-dashed border-ink/15 px-4 py-3 text-sm text-ink/60">
                Buffer n&apos;est pas encore relié : il faut ajouter la clé <code className="rounded bg-paper2 px-1">BUFFER_API_KEY</code> sur le serveur (Buffer → Réglages → API). En attendant, télécharge les images ou le PDF.
            </p>
        );
    if (!state.channels.length) return <p className="rounded-2xl bg-paper2 px-4 py-3 text-sm text-ink/60">Aucun compte Instagram ou LinkedIn n&apos;est branché sur Buffer.</p>;

    return (
        <div className="space-y-5">
            {/* Comptes */}
            <div className="flex flex-wrap gap-2">
                {state.channels.map((c) => {
                    const on = picked.includes(c.id);
                    return (
                        <button
                            key={c.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                            className={`wk-press inline-flex items-center gap-2.5 rounded-full border py-1.5 pl-1.5 pr-4 text-sm font-semibold ${on ? "border-ink bg-ink text-white" : "border-ink/15 bg-white text-ink/60"}`}
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element -- avatar du compte, servi par Buffer */}
                            <img src={c.avatar} alt="" className="h-7 w-7 rounded-full bg-paper2 object-cover" />
                            {LABEL[c.service]} · {c.name}
                            {on && <Check className="h-4 w-4" />}
                        </button>
                    );
                })}
            </div>

            {/* Légendes */}
            {services.map((s) => {
                const text = caption(s);
                return (
                    <label key={s} className="block">
                        <span className="flex items-baseline justify-between gap-2 text-xs font-bold text-ink/60">
                            Légende {LABEL[s]}
                            <span className="flex items-center gap-3">
                                {captions[s] !== undefined && (
                                    <button type="button" onClick={() => setCaptions((c) => ({ ...c, [s]: undefined }))} className="inline-flex items-center gap-1 font-semibold text-ink/50 hover:text-accentdark">
                                        <RotateCcw className="h-3 w-3" /> Reprendre du carrousel
                                    </button>
                                )}
                                <span className={`font-semibold tabular-nums ${text.length > MAX[s] * 0.9 ? "text-accentdark" : "text-ink/35"}`}>{`${text.length}/${MAX[s]}`}</span>
                            </span>
                        </span>
                        <textarea value={text} onChange={(e) => setCaptions((c) => ({ ...c, [s]: e.target.value }))} rows={7} maxLength={MAX[s]} className={`${input} mt-1`} />
                    </label>
                );
            })}

            {/* Quand */}
            <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-ink/60">Quand ?</legend>
                {(
                    [
                        ["draft", "Brouillon dans Buffer", "Recommandé : tu relis dans Buffer avant de programmer."],
                        ["queue", "File d'attente", "Au prochain créneau libre de Buffer."],
                        ["schedule", "À une date précise", null],
                    ] as const
                ).map(([m, label, hint]) => (
                    <label key={m} className="flex cursor-pointer items-start gap-2.5 text-sm">
                        <input type="radio" name="buffer-mode" checked={mode === m} onChange={() => setMode(m)} className="mt-1 accent-[#ff6a1a]" />
                        <span>
                            <span className="font-semibold">{label}</span>
                            {hint && <span className="block text-xs text-ink/50">{hint}</span>}
                        </span>
                    </label>
                ))}
                {mode === "schedule" && <input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className={`${input} ml-6 w-auto`} aria-label="Date et heure de publication" />}
            </fieldset>

            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={send} disabled={sending || !chosen.length} className="btn-orange px-5 py-2.5 text-sm disabled:opacity-60">
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {sending ? "Envoi des images…" : mode === "draft" ? "Créer le brouillon" : "Envoyer à Buffer"}
                </button>
                <a href="https://publish.buffer.com" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-ink/55 hover:text-accentdark">
                    Ouvrir Buffer <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <Link href="/dashboard/calendrier/" className="inline-flex items-center gap-1 text-sm font-semibold text-ink/55 hover:text-accentdark">
                    <CalendarDays className="h-3.5 w-3.5" /> Calendrier
                </Link>
            </div>
            {result && (
                <p role="status" className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${result.ok ? "bg-leaf/20 text-[#2f6e14]" : "bg-red-50 text-red-700"}`}>
                    {result.text}
                </p>
            )}
        </div>
    );
}
