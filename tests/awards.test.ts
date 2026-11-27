import { test } from "node:test";
import assert from "node:assert/strict";
import { closedPeriods, metricLabel, periodLabel, periodRange, pickWinners, summarizeAwards, yearBasis, type AwardWin } from "../src/lib/awardRules";

test("prix : périodes d'une semaine, d'un mois, d'une année", () => {
    assert.deepEqual(periodRange("week", "2026-11-16"), { from: "2026-11-16", to: "2026-11-22" });
    assert.deepEqual(periodRange("month", "2028-02"), { from: "2028-02-01", to: "2028-02-29" });
    assert.deepEqual(periodRange("year", "2025"), { from: "2025-01-01", to: "2025-12-31" });
    assert.equal(periodLabel("week", "2026-06-01"), "semaine du 1er juin 2026");
    assert.equal(periodLabel("month", "2026-08"), "août 2026");
});

test("prix : seules les périodes terminées et entièrement suivies sont primées", () => {
    // Suivi commencé un mercredi : la première semaine complète commence le lundi suivant
    const p = closedPeriods("2026-11-27", "2026-10-07");
    assert.equal(p.week[0], "2026-10-12");
    assert.equal(p.week.at(-1), "2026-11-16", "la semaine en cours n'est pas primée");
    assert.deepEqual(p.month, [], "octobre est incomplet, novembre pas terminé");
    assert.deepEqual(closedPeriods("2026-12-01", "2026-10-01").month, ["2026-10", "2026-11"]);
    // Le lundi même : la semaine précédente vient de se terminer
    assert.equal(closedPeriods("2026-11-23", "2026-11-09").week.at(-1), "2026-11-16");
    assert.deepEqual(closedPeriods("2026-11-27", null).year, ["2022", "2023", "2024", "2025"]);
    assert.deepEqual(closedPeriods("2026-11-27", null).week, []);
});

test("prix : une année d'avant le suivi par jour est classée sur les articles publiés", () => {
    assert.equal(yearBasis("2025", "2026-10-07"), "published");
    assert.equal(yearBasis("2027", "2026-10-07"), "views");
    assert.equal(yearBasis("2025", null), "published");
});

test("prix : podium au-dessus du minimum", () => {
    const w = pickWinners([{ id: "a", value: 40 }, { id: "b", value: 90 }, { id: "c", value: 10 }, { id: "d", value: 60 }], 3, 20);
    assert.deepEqual(w.map((x) => [x.id, x.rank]), [["b", 1], ["d", 2], ["a", 3]]);
    assert.deepEqual(pickWinners([{ value: 2 }], 1, 3), []);
});

const win = (kind: AwardWin["kind"], period: string, rank = 1): AwardWin => ({ kind, period, rank, value: 100, basis: "views", category: null });

test("prix : badges du plus prestigieux au moins prestigieux, un par prix", () => {
    const badges = summarizeAwards([win("week-views", "2026-11-16", 2), win("week-views", "2026-10-12", 1), win("week-views", "2026-11-09", 1), win("year-views", "2025", 3), win("month-views", "2026-10", 1)]);
    assert.deepEqual(badges.map((b) => b.kind), ["year-views", "month-views", "week-views"]);
    assert.equal(badges[0].text, "3e de l'année 2025");
    assert.equal(badges[1].text, "Top du mois d'octobre");
    assert.equal(badges[0].title, "Article de l'année · 2025 (3e)");
    const week = badges[2];
    assert.equal(week.count, 3);
    assert.equal(week.rank, 1);
    assert.equal(week.period, "2026-11-09", "meilleur rang, le plus récent");
    assert.match(week.title, /^3 fois dans le Top de la semaine/);
    assert.equal(summarizeAwards([win("week-views", "2026-11-16"), win("month-views", "2026-10"), win("year-views", "2025")], 2).length, 2);
    const cat = summarizeAwards([{ ...win("year-category", "2025"), category: { slug: "sciences", name: "Sciences", color: "#000" } }]);
    assert.equal(cat[0].title, "Lauriers de la rubrique Sciences · 2025");
    assert.equal(cat[0].text, "Lauriers Sciences 2025");
    assert.equal(summarizeAwards([win("year-views", "2024")])[0].text, "Article de l'année 2024");
    assert.equal(summarizeAwards([win("month-rookie", "2026-03")])[0].text, "Révélation de mars");
});

test("prix : libellés des scores", () => {
    assert.equal(metricLabel("views", 1234), "1 234 lectures");
    assert.equal(metricLabel("comments", 1), "1 commentaire");
});
