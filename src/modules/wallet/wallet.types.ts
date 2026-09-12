import { z } from "zod";

export const initiateTopupSchema = z.object({
  amountKobo: z.number().int().positive().min(10000), // min ₦100 top-up
});
