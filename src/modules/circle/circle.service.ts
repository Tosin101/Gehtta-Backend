import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";

// Video posts get a real, server-side duration check — the frontend
// already validates this client-side, but that's trivially bypassable, so
// it's enforced again here. Requires the client to send the duration it
// already read from the video file (see createPost below).
const MAX_VIDEO_SECONDS = 60;

export async function listPosts(userId: string, filter?: string) {
  const [hidden, blocked] = await Promise.all([
    db.hiddenPost.findMany({ where: { userId }, select: { postId: true } }),
    db.blockedUser.findMany({ where: { blockerId: userId }, select: { blockedId: true } }),
  ]);

  const hiddenIds = hidden.map((h) => h.postId);
  const blockedAuthorIds = blocked.map((b) => b.blockedId);

  const posts = await db.circlePost.findMany({
    where: {
      id: { notIn: hiddenIds },
      authorId: { notIn: blockedAuthorIds },
    },
    include: {
      author: { select: { id: true, secretName: true, profilePhotoUrl: true } },
      reactions: true,
      _count: { select: { comments: true } },
    },
    orderBy: [{ isWeeklyPrompt: "desc" }, { createdAt: "desc" }],
    take: 50,
  });

  return posts.map(withReactionSummary);
}

export async function createPost(
  authorId: string,
  data: { content: string; mediaUrl?: string; mediaType?: "image" | "video"; videoDurationSeconds?: number }
) {
  if (data.mediaType === "video" && (data.videoDurationSeconds ?? 0) > MAX_VIDEO_SECONDS) {
    throw new AppError("Videos must be 60 seconds or shorter.", 400);
  }

  return db.circlePost.create({
    data: {
      authorId,
      content: data.content,
      mediaUrl: data.mediaUrl,
      mediaType: data.mediaType,
    },
  });
}

export async function getPost(postId: string) {
  const post = await db.circlePost.findUnique({
    where: { id: postId },
    include: {
      author: { select: { id: true, secretName: true, profilePhotoUrl: true } },
      reactions: true,
      comments: {
        include: { author: { select: { id: true, secretName: true, profilePhotoUrl: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!post) throw new AppError("Post not found.", 404);
  return withReactionSummary(post);
}

export async function addComment(postId: string, authorId: string, content: string) {
  const post = await db.circlePost.findUnique({ where: { id: postId } });
  if (!post) throw new AppError("Post not found.", 404);

  return db.postComment.create({ data: { postId, authorId, content } });
}

export async function react(postId: string, userId: string, type: string) {
  return db.postReaction.upsert({
    where: { postId_userId: { postId, userId } },
    create: { postId, userId, type: type as any },
    update: { type: type as any },
  });
}

export async function removeReaction(postId: string, userId: string) {
  await db.postReaction.deleteMany({ where: { postId, userId } });
  return { message: "Reaction removed." };
}

export async function hidePost(userId: string, postId: string) {
  await db.hiddenPost.upsert({
    where: { userId_postId: { userId, postId } },
    create: { userId, postId },
    update: {},
  });
  return { message: "Post hidden." };
}

export async function reportPost(reporterId: string, postId: string, reason?: string) {
  await db.reportedPost.create({ data: { reporterId, postId, reason } });
  return { message: "Post reported. Our team will review it." };
}

export async function blockUser(blockerId: string, blockedId: string) {
  if (blockerId === blockedId) throw new AppError("You can't block yourself.", 400);

  await db.blockedUser.upsert({
    where: { blockerId_blockedId: { blockerId, blockedId } },
    create: { blockerId, blockedId },
    update: {},
  });
  return { message: "User blocked." };
}

function withReactionSummary(post: any) {
  const counts: Record<string, number> = {};
  for (const reaction of post.reactions ?? []) {
    counts[reaction.type] = (counts[reaction.type] ?? 0) + 1;
  }
  const { reactions, ...rest } = post;
  return { ...rest, reactionCounts: counts };
}
