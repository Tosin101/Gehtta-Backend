import { z } from "zod";

export const updateProfileSchema = z.object({
  secretName: z.string().min(2).max(30).optional(),
  realName: z.string().min(2).max(80).optional(),
  gender: z.enum(["MALE", "FEMALE"]).optional(),
  dateOfBirth: z.string().date().optional(), // "YYYY-MM-DD"
  incomeBracket: z
    .enum(["BELOW_100K", "FROM_100K_TO_500K", "FROM_500K_TO_1M", "ABOVE_1M"])
    .optional(),
  bio: z.string().max(300).optional(),
  traits: z.array(z.string()).max(10).optional(),
});

export const submitQuizSchema = z.object({
  // { "0": "A real friendship", "1": "Practical help", ... } — key is the
  // question's index (0-9) as a string, value is the exact option text
  // from quiz-questions.ts. Validated against real option text server-side.
  answers: z.record(z.string(), z.string()),
});

export const submitIdVerificationSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  dateOfBirth: z.string().date(),
  idType: z.enum(["NATIONAL_ID", "PASSPORT", "DRIVERS_LICENSE", "VOTERS_ID"]),
  idNumber: z.string().min(4),
});

export const presignUploadSchema = z.object({
  folder: z.enum(["profile-photos", "voice-intros"]),
  fileExtension: z.string().min(1).max(5),
});

export const confirmUploadSchema = z.object({
  folder: z.enum(["profile-photos", "voice-intros"]),
  publicUrl: z.string().url(),
});
