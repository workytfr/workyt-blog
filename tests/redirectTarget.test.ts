import { test } from "node:test";
import assert from "node:assert/strict";
import { internalPage, internalPath } from "../src/lib/redirectTarget";
import { SITE } from "../src/lib/site";

test("redirection : la page du blog à vérifier", () => {
    assert.deepEqual(internalPage("/mon-article/"), { kind: "post", slug: "mon-article" });
    assert.deepEqual(internalPage("/Mon-Article?x=1#suite"), { kind: "post", slug: "mon-article" });
    assert.deepEqual(internalPage(`${SITE.url}/mon-article/`), { kind: "post", slug: "mon-article" }, "adresse complète du blog");
    assert.deepEqual(internalPage("/category/culture/"), { kind: "category", slug: "culture" });
    assert.deepEqual(internalPage("/category/culture/feed/"), { kind: "category", slug: "culture" });
    assert.deepEqual(internalPage("/tag/cinema/page/2/"), { kind: "tag", slug: "cinema" });
    assert.deepEqual(internalPage("/author/nadir/"), { kind: "author", slug: "nadir" });
    assert.equal(internalPage("/category/")?.kind, "unknown");
    assert.equal(internalPage("/tag/cinema/feed/")?.kind, "unknown");
    assert.equal(internalPage("/un/chemin/inconnu/")?.kind, "unknown");
});

test("redirection : rien à vérifier pour l'accueil, les pages fixes, les fichiers et l'externe", () => {
    for (const to of ["/", "/?s=mot", "/palmares/", "/ponda-podcast/page/2/", "/category/ponda-podcast/", "/page/3/", "/go/livre/", "/sitemap_index.xml", "https://example.com/mon-article/"]) {
        assert.equal(internalPage(to), null, to);
    }
});

test("redirection : chemin d'une adresse du blog, null si elle est externe ou invalide", () => {
    assert.equal(internalPath(`${SITE.url}/a/?x=1`), "/a/?x=1");
    assert.equal(internalPath("//example.com/a/"), null);
    assert.equal(internalPath("https://example.com/a/"), null);
    assert.equal(internalPath("javascript:alert(1)"), null);
    assert.equal(internalPath("n'importe quoi"), null);
});
