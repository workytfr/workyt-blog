/**
 * Aperçu du palmarès : calcule les prix des périodes terminées SANS RIEN
 * ENREGISTRER (lecture seule), et affiche les gagnants.
 *   MONGODB_URI=… node --conditions=react-server --import tsx scripts/palmares-apercu.ts
 */
import mongoose from "mongoose";
import { runAwards } from "../src/lib/awards";
import { AWARD_KINDS, AWARD_KIND_IDS, metricLabel, periodLabel } from "../src/lib/awardRules";
import Post from "../src/models/Post";
import Category from "../src/models/Category";
import ViewDay from "../src/models/ViewDay";

async function main() {
    const { preview } = await runAwards(undefined, { dryRun: true });
    const first = await ViewDay.findOne().sort({ day: 1 }).select("day").lean();
    console.log(`Lectures suivies jour par jour depuis : ${first?.day ?? "jamais"}\n`);

    const ids = preview.flatMap((p) => p.winners.map((w) => w.post));
    const posts = new Map((await Post.find({ _id: { $in: ids } }).select("title slug").lean()).map((p) => [String(p._id), p]));
    const cats = new Map((await Category.find().select("name").lean()).map((c) => [String(c._id), c.name]));

    const order = (k: string) => AWARD_KIND_IDS.indexOf(k as never);
    preview.sort((a, b) => b.period.localeCompare(a.period) || order(a.kind) - order(b.kind));
    for (const p of preview) {
        const meta = AWARD_KINDS[p.kind];
        console.log(`■ ${meta.label} · ${periodLabel(meta.scope, p.period)}${p.basis === "published" ? " (articles publiés cette année, lectures totales)" : ""}`);
        for (const w of p.winners) {
            const post = posts.get(String(w.post));
            const cat = w.category ? ` [${cats.get(String(w.category))}]` : "";
            console.log(`   ${w.rank}. ${post?.title ?? "?"}${cat} — ${metricLabel(meta.metric, w.value)} — /${post?.slug}/`);
        }
    }
    if (!preview.length) console.log("Aucun prix à décerner pour l'instant.");
    await mongoose.disconnect();
}

main().catch(async (e) => {
    console.error(e);
    await mongoose.disconnect();
    process.exit(1);
});
