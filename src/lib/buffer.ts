import "server-only";
import { memoized } from "./content";
import { PostError } from "./posts";

/**
 * Buffer (https://developers.buffer.com) : envoi des carrousels en brouillon
 * ou dans la file, et lecture des publications pour le calendrier.
 * Clé dans BUFFER_API_KEY (Réglages → API de Buffer, droits posts + assets:write).
 * Sans clé, tout reste caché : le reste du dashboard marche sans Buffer.
 */

const API = "https://api.buffer.com";
const UPLOADS = "https://uploads.buffer.com/uploads";

export const bufferConfigured = () => !!process.env.BUFFER_API_KEY;

/** Réseaux gérés ici (ceux des carrousels) */
export type BufferService = "instagram" | "linkedin";
export const SERVICE_LABELS: Record<BufferService, string> = { instagram: "Instagram", linkedin: "LinkedIn" };

export interface BufferChannel {
    id: string;
    name: string;
    service: BufferService;
    avatar: string;
}

export type BufferStatus = "draft" | "error" | "needs_approval" | "scheduled" | "sending" | "sent";

export interface BufferPost {
    id: string;
    status: BufferStatus;
    /** Date prévue, ou d'envoi ; null pour un brouillon sans date */
    at: string | null;
    service: string;
    channelId: string;
    text: string;
    thumbnail: string | null;
    images: number;
    link: string | null;
}

function key(): string {
    const k = process.env.BUFFER_API_KEY;
    if (!k) throw new PostError("Buffer n'est pas encore relié (clé BUFFER_API_KEY absente).", 503);
    return k;
}

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const res = await fetch(API, {
        method: "POST",
        headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
    });
    if (res.status === 401) throw new PostError("Clé Buffer refusée : elle a peut-être été supprimée.", 502);
    if (res.status === 429) throw new PostError("Trop de demandes à Buffer : réessaie dans quelques minutes.", 429);
    const json = (await res.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null;
    if (!res.ok || !json?.data) throw new PostError(`Buffer : ${json?.errors?.[0]?.message ?? `erreur ${res.status}`}`, 502);
    return json.data;
}

/** Organisation Buffer (la première du compte, ou BUFFER_ORGANIZATION_ID), gardée 1 h */
export function bufferOrganization(): Promise<string> {
    if (process.env.BUFFER_ORGANIZATION_ID) return Promise.resolve(process.env.BUFFER_ORGANIZATION_ID);
    return memoized("buffer:org", 60 * 60_000, async () => {
        const d = await gql<{ account: { organizations: { id: string }[] } }>(`query { account { organizations { id } } }`);
        const id = d.account.organizations[0]?.id;
        if (!id) throw new PostError("Aucune organisation sur le compte Buffer.", 502);
        return id;
    });
}

/** Comptes Instagram et LinkedIn branchés sur Buffer, gardés 10 min */
export function bufferChannels(): Promise<BufferChannel[]> {
    return memoized("buffer:channels", 10 * 60_000, async () => {
        const organizationId = await bufferOrganization();
        const d = await gql<{ channels: { id: string; name: string; displayName: string | null; service: string; avatar: string; isDisconnected: boolean; isLocked: boolean }[] }>(
            `query Channels($organizationId: OrganizationId!) {
                channels(input: { organizationId: $organizationId }) { id name displayName service avatar isDisconnected isLocked }
            }`,
            { organizationId }
        );
        return d.channels
            .filter((c) => (c.service === "instagram" || c.service === "linkedin") && !c.isDisconnected && !c.isLocked)
            .map((c) => ({ id: c.id, name: c.displayName || c.name, service: c.service as BufferService, avatar: c.avatar }));
    });
}

/** Envoie un fichier chez Buffer (téléversement en une requête) et renvoie l'identifiant de l'asset */
export async function bufferUpload(data: Buffer, filename: string): Promise<string> {
    const organizationId = await bufferOrganization();
    const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
    const res = await fetch(UPLOADS, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${key()}`,
            "Tus-Resumable": "1.0.0",
            "Content-Type": "application/offset+octet-stream",
            "Upload-Length": String(data.length),
            "Upload-Metadata": `filename ${b64(filename)},organizationId ${b64(organizationId)}`,
        },
        body: new Uint8Array(data),
        signal: AbortSignal.timeout(60_000),
    });
    if (res.status === 403) throw new PostError("La clé Buffer n'a pas le droit d'envoyer des images (assets:write).", 502);
    if (res.status === 429) throw new PostError("Trop d'images envoyées à Buffer : réessaie dans une minute.", 429);
    const json = (await res.json().catch(() => null)) as { id?: string } | null;
    if (!res.ok || !json?.id) throw new PostError(`Envoi de l'image à Buffer impossible (erreur ${res.status}).`, 502);
    return json.id;
}

export type BufferMode = "draft" | "queue" | "schedule";

/**
 * Crée la publication : brouillon (rien ne part sans relecture dans Buffer),
 * file d'attente, ou date précise. Plusieurs images = carrousel.
 */
export async function bufferCreatePost(input: { channel: BufferChannel; text: string; assetIds: string[]; mode: BufferMode; dueAt?: string; altText?: string[] }): Promise<{ id: string }> {
    const post: Record<string, unknown> = {
        channelId: input.channel.id,
        text: input.text,
        schedulingType: "automatic",
        needsApproval: false,
        mode: input.mode === "schedule" ? "customScheduled" : "addToQueue",
        assets: input.assetIds.map((id, i) => ({ image: { id, ...(input.altText?.[i] ? { metadata: { altText: input.altText[i] } } : {}) } })),
        ...(input.mode === "draft" ? { saveToDraft: true } : {}),
        ...(input.mode === "schedule" && input.dueAt ? { dueAt: input.dueAt } : {}),
        ...(input.channel.service === "instagram" ? { metadata: { instagram: { type: "post", shouldShareToFeed: true } } } : {}),
    };
    const d = await gql<{ createPost: { __typename: string; post?: { id: string }; message?: string } }>(
        `mutation CreatePost($input: CreatePostInput!) {
            createPost(input: $input) {
                __typename
                ... on PostActionSuccess { post { id } }
                ... on MutationError { message }
            }
        }`,
        { input: post }
    );
    if (!d.createPost.post) throw new PostError(`Buffer (${SERVICE_LABELS[input.channel.service]}) : ${d.createPost.message ?? "publication refusée"}`, 502);
    return { id: d.createPost.post.id };
}

type RawPost = {
    id: string;
    status: BufferStatus;
    dueAt: string | null;
    sentAt: string | null;
    channelService: string;
    channelId: string;
    text: string;
    externalLink: string | null;
    assets: { thumbnail: string; type: string }[];
};

const POST_FIELDS = `id status dueAt sentAt channelService channelId text externalLink assets { thumbnail type }`;
const toPost = (p: RawPost): BufferPost => ({
    id: p.id,
    status: p.status,
    at: p.sentAt ?? p.dueAt,
    service: p.channelService,
    channelId: p.channelId,
    text: p.text,
    thumbnail: p.assets[0]?.thumbnail ?? null,
    images: p.assets.length,
    link: p.externalLink,
});

/** Publications Buffer entre deux dates (calendrier), 300 au plus. Pas de cache : un carrousel envoyé doit y paraître aussitôt. */
export async function bufferPosts(from: Date, to: Date): Promise<BufferPost[]> {
    {
        const organizationId = await bufferOrganization();
        const out: BufferPost[] = [];
        let after: string | null = null;
        for (let page = 0; page < 6; page++) {
            const d: { posts: { edges: { node: RawPost }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } = await gql(
                `query Posts($organizationId: OrganizationId!, $start: DateTime!, $end: DateTime!, $after: String) {
                    posts(first: 50, after: $after, input: {
                        organizationId: $organizationId,
                        filter: { dueAt: { start: $start, end: $end } }
                    }) {
                        edges { node { ${POST_FIELDS} } }
                        pageInfo { hasNextPage endCursor }
                    }
                }`,
                { organizationId, start: from.toISOString(), end: to.toISOString(), after }
            );
            out.push(...d.posts.edges.map((e) => toPost(e.node)));
            if (!d.posts.pageInfo.hasNextPage || !d.posts.pageInfo.endCursor) break;
            after = d.posts.pageInfo.endCursor;
        }
        // Les brouillons ont leur propre liste
        return out.filter((p) => p.status !== "draft" && p.at && new Date(p.at) >= from && new Date(p.at) < to);
    }
}

/** Brouillons Buffer en attente de relecture (les 20 plus récents) */
export async function bufferDrafts(): Promise<BufferPost[]> {
    {
        const organizationId = await bufferOrganization();
        const d = await gql<{ posts: { edges: { node: RawPost }[] } }>(
            `query Drafts($organizationId: OrganizationId!) {
                posts(first: 20, input: { organizationId: $organizationId, filter: { status: [draft] }, sort: [{ field: createdAt, direction: desc }] }) {
                    edges { node { ${POST_FIELDS} } }
                }
            }`,
            { organizationId }
        );
        return d.posts.edges.map((e) => toPost(e.node));
    }
}
