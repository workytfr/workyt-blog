import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import { AWARD_KIND_IDS } from "@/lib/awardRules";

/**
 * Prix du blog (palmarès) : un document par prix et par période, figé une
 * fois décerné. Les lectures par jour (ViewDay) s'effacent après 400 jours,
 * on ne peut donc pas recalculer un palmarès ancien : on le garde ici.
 * Un document sans gagnant marque une période déjà examinée (pas assez de
 * lectures, de commentaires…) pour ne pas la recalculer chaque nuit.
 */
const WinnerSchema = new Schema(
    {
        post: { type: Schema.Types.ObjectId, ref: "Post", required: true },
        /** 1, 2, 3 */
        rank: { type: Number, required: true },
        /** Lectures, commentaires ou réactions sur la période */
        value: { type: Number, default: 0 },
        /** Prix par rubrique : la rubrique de premier niveau */
        category: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    },
    { _id: false }
);

const AwardSchema = new Schema(
    {
        kind: { type: String, enum: AWARD_KIND_IDS, required: true },
        /** « 2026-11-16 » (lundi de la semaine), « 2026-11 » ou « 2026 » */
        period: { type: String, required: true },
        /** views : lectures de la période ; published : lectures totales des articles publiés cette année-là (années d'avant le suivi par jour) */
        basis: { type: String, enum: ["views", "published"], default: "views" },
        winners: { type: [WinnerSchema], default: [] },
    },
    { timestamps: true, versionKey: false }
);

AwardSchema.index({ kind: 1, period: 1 }, { unique: true });
AwardSchema.index({ "winners.post": 1 });

export type AwardDoc = InferSchemaType<typeof AwardSchema> & { _id: mongoose.Types.ObjectId; createdAt: Date; updatedAt: Date };

const Award: Model<AwardDoc> = (mongoose.models.Award as Model<AwardDoc>) || mongoose.model<AwardDoc>("Award", AwardSchema);
export default Award;
