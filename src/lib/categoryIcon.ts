import { resolveIconName } from "workyt-icons";

/** Slugs du blog qui portent le nom d'une autre icône du paquet workyt-icons */
export const BLOG_ICON_SLUGS: Record<string, string> = {
    technologie: "codworkyt",
    technologies: "codworkyt",
    // Ponda Podcast : le casque d'écoute
    "ponda-podcast": "ecoute",
};

/** Nom de l'icône d'une rubrique (le journal si la rubrique n'a pas d'icône à elle) */
export function categoryIconName(slug: string): string {
    return resolveIconName(BLOG_ICON_SLUGS[slug] ?? slug) ?? "journal";
}
