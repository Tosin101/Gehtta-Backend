import { z } from "zod";

export const createEventSchema = z
  .object({
    tier: z.enum(["CLASSIC", "SPECIAL", "MATCH_MAKE", "GOLDEN_TICKET"]),
    title: z.string().min(3).max(80),
    venueName: z.string().min(2),
    venueAddress: z.string().min(5),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    scheduledAt: z.string().datetime(),
    maleSeatsTotal: z.number().int().positive(),
    femaleSeatsTotal: z.number().int().positive(),
    minAge: z.number().int().min(18).optional(),
    maxAge: z.number().int().optional(),
    priceKobo: z.number().int().min(0).default(0),
    isStrictInnerCircle: z.boolean().default(false),
  })
  .refine((data) => data.maleSeatsTotal === data.femaleSeatsTotal, {
    message: "Male and female seats must be equal.",
    path: ["femaleSeatsTotal"],
  });

export const submitRatingSchema = z.object({
  rateeId: z.string().uuid(),
  score: z.number().int().min(1).max(10),
  traits: z.array(z.string()).max(5).default([]),
});
