import { normalizePath } from "./redirects";
import { SITE } from "./site";
import { PONDA } from "./ponda";

/** Page du blog dont l'existence se vérifie en base (« unknown » : aucune page n'a cette forme) */
export interface InternalPage {
    kind: "post" | "category" | "tag" | "author" | "unknown";
    slug: string;
}

/** Débuts d'adresse servis par le blog sans article derrière : rien à vérifier */
const FIXED = new Set(["page", "feed", "search", "connexion", "dashboard", "api", "go", "og", "palmares", PONDA.slug, "sitemaps", "wp-json", "wp-content"]);

/** Chemin d'une adresse du blog, courte ou complète ; null si elle est externe ou invalide */
export function internalPath(to: string): string | null {
    if (/^\/(?!\/)/.test(to)) return to;
    try {
        const u = new URL(to);
        return /^https?:$/.test(u.protocol) && u.host === new URL(SITE.url).host ? `${u.pathname}${u.search}` : null;
    } catch {
        return null;
    }
}

/** La page à vérifier derrière une adresse ; null : externe, accueil, page fixe ou fichier */
export function internalPage(to: string): InternalPage | null {
    const path = internalPath(to);
    if (!path) return null;
    const parts = normalizePath(path.split(/[?#]/, 1)[0])
        .split("/")
        .filter(Boolean);
    const [first, second, ...rest] = parts;
    if (!first || FIXED.has(first) || (parts.length === 1 && first.includes("."))) return null;
    if (first === "category" || first === "tag" || first === "author") {
        const paged = rest.length === 2 && rest[0] === "page" && /^\d+$/.test(rest[1]);
        const feed = first === "category" && rest.length === 1 && rest[0] === "feed";
        if (!second || (rest.length && !paged && !feed)) return { kind: "unknown", slug: parts.join("/") };
        // Rubrique créée à la première visite de sa page
        return first === "category" && second === PONDA.slug ? null : { kind: first, slug: second };
    }
    return parts.length === 1 ? { kind: "post", slug: first } : { kind: "unknown", slug: parts.join("/") };
}
