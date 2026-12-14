import { test } from "node:test";
import assert from "node:assert/strict";
import { postDescription } from "../src/lib/seo";
import { categoryHref, cleanPonda, episodeLabel, formatDuration, isPondaPost, pondaEpisode, PONDA_MAX_GUESTS, PONDA_PLATFORMS_URL } from "../src/lib/ponda";
import { parseVokytNote } from "../src/editor/nodes";

const seo = { noindex: false, nofollow: false, focusKeywords: [] };

test("description : l'intertitre collé au début de l'extrait est retiré", () => {
    const excerpt = "Une langue qui change selon les situations On a parfois l’impression de parler « normalement », comme si notre manière de nous exprimer était toujours la même.";
    const contentHtml = "<h2>Une langue qui change selon les situations</h2><p>On a parfois l’impression de parler…</p>";
    assert.equal(postDescription({ excerpt, contentHtml, seo }), "On a parfois l’impression de parler « normalement », comme si notre manière de nous exprimer était toujours la même.");
});

test("description : l'extrait est gardé quand il ne commence pas par un intertitre", () => {
    const excerpt = "Tu es étudiant ou lycéen et tu voudrais mieux gérer ton temps ? Notion peut t'aider.";
    assert.equal(postDescription({ excerpt, contentHtml: "<p>Tu es étudiant…</p><h2>Notion</h2>", seo }), excerpt);
    assert.equal(postDescription({ excerpt, contentHtml: "<h2>Autre titre</h2><p>…</p>", seo }), excerpt);
    // Reste trop court après l'intertitre : on ne coupe pas
    assert.equal(postDescription({ excerpt: "Mon titre Court.", contentHtml: "<h2>Mon titre</h2>", seo }), "Mon titre Court.");
});

test("description : la description SEO passe avant l'extrait", () => {
    assert.equal(postDescription({ excerpt: "Extrait", contentHtml: "", seo: { ...seo, description: "Écrite à la main" } }), "Écrite à la main");
});

test("Ponda Podcast : adresse de la rubrique et épisodes", () => {
    assert.equal(categoryHref("ponda-podcast"), "/ponda-podcast/");
    assert.equal(categoryHref("culture"), "/category/culture/");
    assert.equal(isPondaPost({ categories: [{ slug: "culture" }, { slug: "ponda-podcast" }] }), true);
    assert.equal(isPondaPost({ categories: [{ slug: "culture" }] }), false);
});

test("Vokyt : identifiant lu dans un identifiant ou un lien d'écoute", () => {
    assert.equal(parseVokytNote("note_8f3k2m"), "note_8f3k2m");
    assert.equal(parseVokytNote(" https://vokyt.cc/ecouter/note_8f3k2m?x=1 "), "note_8f3k2m");
    assert.equal(parseVokytNote("https://open.spotify.com/episode/abc"), null);
});

test("Ponda Podcast : la vidéo du live devient le lecteur de l'émission", () => {
    const html =
        '<p class="lead">Notre live est disponible en rediffusion :</p>' +
        '<div data-youtube-video><iframe width="0" height="0" allowfullscreen="true" src="https://www.youtube-nocookie.com/embed/jgD7YHSYpMk?rel=1" loading="lazy"></iframe></div>' +
        '<p><a href="https://open.spotify.com/episode/5lcdnI83pT2ARhSJhb7S0l" target="_blank" rel="noopener noreferrer">https://open.spotify.com/episode/5lcdnI83pT2ARhSJhb7S0l<img class="wk-fav" src="/api/favicon/open.spotify.com/" alt="" width="16" height="16"></a></p>' +
        '<p>Sur les autres plateformes : <a href="https://smartlink.ausha.co/ponda-podcast" target="_blank">lien</a></p>';
    const { html: out, media } = pondaEpisode(html);
    assert.deepEqual(media, { youtubeId: "jgD7YHSYpMk", spotifyUrl: "https://open.spotify.com/episode/5lcdnI83pT2ARhSJhb7S0l", platformsUrl: "https://smartlink.ausha.co/ponda-podcast" });
    // Plus d'iframe au chargement : la miniature, et le lecteur au clic
    assert.ok(!out.includes("<iframe"));
    assert.ok(out.includes('data-yt="jgD7YHSYpMk"'));
    assert.ok(out.includes("https://i.ytimg.com/vi/jgD7YHSYpMk/hqdefault.jpg"));
    // Le paragraphe qui ne contenait que le lien Spotify est repris dans le lecteur
    assert.equal(out.split("open.spotify.com/episode").length - 1, 1);
    // La phrase avec le lien Ausha reste dans le texte
    assert.ok(out.includes("Sur les autres plateformes"));
});

test("Ponda Podcast : sans vidéo, le texte reste tel quel ; la signature des citations passe dans <cite>", () => {
    const html = "<p>Texte</p><blockquote><p>Une phrase de l'invitée.</p><p>— Zohra C.</p></blockquote>";
    const { html: out, media } = pondaEpisode(html);
    assert.equal(media.youtubeId, null);
    assert.equal(media.platformsUrl, PONDA_PLATFORMS_URL);
    assert.equal(out, "<p>Texte</p><blockquote><p>Une phrase de l'invitée.</p><cite>Zohra C.</cite></blockquote>");
});

test("Ponda Podcast : fiche d'épisode nettoyée, plusieurs intervenants", () => {
    const info = cleanPonda({
        season: "1",
        episode: 0,
        durationMin: "64",
        liveDate: "2024-05-22",
        guests: [
            { name: "  Zohra   C. ", role: "conseillère d'orientation", bio: "" },
            { name: "", role: "sans nom : ignoré" },
            { name: "Karim B.", role: "étudiant", bio: "En deuxième année de BUT." },
            "pas un objet",
        ],
    });
    assert.deepEqual(info, {
        season: 1,
        episode: null,
        durationMin: 64,
        liveDate: "2024-05-22",
        guests: [
            { name: "Zohra C.", role: "conseillère d'orientation", bio: "" },
            { name: "Karim B.", role: "étudiant", bio: "En deuxième année de BUT." },
        ],
    });
    const many = Array.from({ length: 10 }, (_, i) => ({ name: `Invité ${i}` }));
    assert.equal(cleanPonda({ guests: many }).guests.length, PONDA_MAX_GUESTS);
    assert.equal(cleanPonda({ liveDate: "pas une date" }).liveDate, null);
    assert.equal(cleanPonda(null).guests.length, 0);
});

test("Ponda Podcast : libellés d'épisode et durée", () => {
    assert.equal(episodeLabel({ season: 1 }, 3), "S1 · Épisode 3");
    assert.equal(episodeLabel({ season: null }, 3, true), "Ép. 3");
    assert.equal(episodeLabel({ season: 2 }, 0), "S2");
    assert.equal(formatDuration(45), "45 min");
    assert.equal(formatDuration(64), "1 h 04");
});

test("Ponda Podcast : cartes des intervenants sous le lecteur, texte échappé", () => {
    const html = '<p>Intro</p><div data-youtube-video><iframe src="https://www.youtube-nocookie.com/embed/jgD7YHSYpMk"></iframe></div><p>Suite</p>';
    const { html: out } = pondaEpisode(html, [
        { name: "Zohra C.", role: "conseillère d'orientation", bio: "" },
        { name: "<b>Karim</b>", role: "", bio: "" },
    ]);
    assert.ok(out.indexOf("ponda-guests") > out.indexOf("ponda-player"));
    assert.ok(out.includes('<span class="ponda-guest-av" aria-hidden="true">ZC</span>'));
    assert.ok(out.includes("&lt;b&gt;Karim&lt;/b&gt;"));
    assert.ok(!out.includes("<b>Karim</b>"));
});
