import { Icon } from "workyt-icons/react";
import { awardsOf } from "@/lib/awards";
import { summarizeAwards } from "@/lib/awardRules";

/**
 * Prix d'un article (palmarès) : une étiquette par prix, dans le langage des
 * pastilles posées sur les images (crédit photo, rubriques) : blanc dépoli,
 * icône orange Workyt (famille « récompenses ») et le nom court du prix
 * (le rang seulement pour un 2e ou un 3e).
 * Au survol ou au focus, une bulle nomme le prix et la période.
 * Styles dans globals.css (.wk-award…).
 */

export type MedalSize = "sm" | "md" | "lg" | "xl";

/** L'icône d'un prix dans sa pastille ronde (page palmarès) */
export function AwardMedal({ icon, size = "md", onImage = false, className = "" }: { icon: string; size?: MedalSize; onImage?: boolean; className?: string }) {
    return (
        <span className={`wk-award wk-award--${size} ${onImage ? "wk-award--onimage" : ""} ${className}`} aria-hidden="true">
            <Icon name={icon} className="wk-award-glyph" />
        </span>
    );
}

/** Rang sur la pastille : « 1 » en orange, « 2 » et « 3 » en encre */
export function RankChip({ rank }: { rank: number }) {
    return (
        <span className={`wk-award-rank ${rank === 1 ? "wk-award-rank--1" : ""}`} aria-hidden="true">
            {rank}
        </span>
    );
}

export default async function AwardBadges({
    postId,
    size = "lg",
    max = 3,
    align = "end",
}: {
    postId: string;
    size?: "sm" | "lg";
    max?: number;
    /** end : rangées à droite, bulle ancrée à droite ; start : à gauche (bas de l'image sur mobile) */
    align?: "start" | "end";
}) {
    const badges = summarizeAwards(await awardsOf(postId), max);
    if (!badges.length) return null;
    return (
        <ul className={`wk-awards wk-awards--${size} ${align === "start" ? "wk-awards--start" : ""}`} aria-label="Prix remportés">
            {badges.map((b) => (
                // Focusable : la bulle s'ouvre aussi au clavier et au toucher
                <li key={b.kind} className="wk-awards-item" tabIndex={0}>
                    {/* Sur les cartes, l'icône seule (la bulle dit le reste) ; sur l'article, le nom court du prix (sur mobile, pour le premier seulement) */}
                    <span className={`wk-award-pill ${size === "sm" ? "wk-award-pill--icon" : ""}`} aria-hidden="true">
                        <Icon name={b.icon} className="wk-award-glyph" />
                        {size === "lg" && (
                            <span className="wk-award-label">
                                {b.text}
                                {b.count > 1 && <small> ×{b.count}</small>}
                            </span>
                        )}
                    </span>
                    <span className="wk-award-tip" role="tooltip">
                        {b.title}
                    </span>
                </li>
            ))}
        </ul>
    );
}
