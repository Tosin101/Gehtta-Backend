import { z } from "zod";

export const createPostSchema = z.object({
  content: z.string().min(1).max(2000),
  mediaUrl: z.string().url().optional(),
  mediaType: z.enum(["image", "video"]).optional(),
  // Read client-side from the video file before upload — re-checked server-side too.
  videoDurationSeconds: z.number().optional(),
});

export const createCommentSchema = z.object({
  content: z.string().min(1).max(500),
});

export const reactSchema = z.object({
  type: z.enum(["LIKE", "DISLIKE", "LOVE", "LAUGH", "CLAP", "WOW"]),
});

export const reportPostSchema = z.object({
  reason: z.string().max(300).optional(),
});
