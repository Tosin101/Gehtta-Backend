import { z } from "zod";

export const proposeCallTimeSchema = z.object({
  proposedAt: z.string().datetime(),
});

export const callDecisionSchema = z.object({
  decision: z.enum(["MATCH", "POP"]),
});

export const proposeReservationSchema = z.object({
  restaurantName: z.string().min(1),
  restaurantAddress: z.string().min(1),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  scheduledAt: z.string().datetime().optional(),
  costPerPersonKobo: z.number().int().positive(),
});
