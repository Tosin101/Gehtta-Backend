import { NotificationType, Prisma } from "@prisma/client";
import { db } from "../../db/client";
import { sendNotificationEmail } from "../../lib/resend";

// Types where a missed in-app notification could cost the user something
// real (a match, a reservation, money) also get an email, per the
// "notifications through email and in-app" decision — no push notifications.
const EMAIL_WORTHY_TYPES: NotificationType[] = [
  "REVEAL_PENDING",
  "MATCH_FOUND",
  "CALL_SCHEDULED",
  "CALL_REMINDER",
  "RESERVATION_PENDING",
  "RESERVATION_CONFIRMED",
];

export async function createNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  metadata?: Prisma.InputJsonValue;
}) {
  const notification = await db.notification.create({
    data: {
      userId: params.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      metadata: params.metadata,
    },
  });

  if (EMAIL_WORTHY_TYPES.includes(params.type)) {
    const user = await db.user.findUnique({ where: { id: params.userId } });
    if (user) {
      // Don't let an email provider hiccup break the request that triggered this notification.
      sendNotificationEmail(user.email, params.title, params.body).catch((err) =>
        console.error("Failed to send notification email:", err)
      );
    }
  }

  return notification;
}

export async function listNotifications(userId: string) {
  return db.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function markAsRead(userId: string, notificationId: string) {
  return db.notification.updateMany({
    where: { id: notificationId, userId },
    data: { isRead: true },
  });
}

export async function markAllAsRead(userId: string) {
  return db.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
}
