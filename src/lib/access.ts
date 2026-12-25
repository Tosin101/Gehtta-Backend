import { IdVerificationStatus } from "@prisma/client";
import { env } from "../config/env";
import { AppError } from "../middleware/errorHandler";
import { isAdult, MINIMUM_AGE } from "./age";

/**
 * The gate for anything that puts people in contact with each other: hosting
 * an event, joining one, or rating someone. Must be 18+ and ID verified.
 */
export function assertCanMeetPeople(user: {
  dateOfBirth: Date | null;
  idVerificationStatus: IdVerificationStatus;
}) {
  if (!user.dateOfBirth) {
    throw new AppError("Add your date of birth to your profile first.", 403);
  }
  if (!isAdult(user.dateOfBirth)) {
    throw new AppError(`Gehtta is only for people aged ${MINIMUM_AGE} and over.`, 403);
  }
  if (env.SKIP_ID_CHECK_FOR_TESTING) return; // refused in production, see config/env.ts

  if (user.idVerificationStatus === "PENDING") {
    throw new AppError("Your ID is still being checked. We'll let you know once it's done.", 403);
  }
  if (user.idVerificationStatus !== "VERIFIED") {
    throw new AppError("Verify your ID before meeting people on Gehtta.", 403);
  }
}
