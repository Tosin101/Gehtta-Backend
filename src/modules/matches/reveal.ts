import { Call } from "@prisma/client";
import { db } from "../../db/client";

/** True only if these two people share a match where BOTH chose to reveal. */
export async function haveBothRevealed(userOneId: string, userTwoId: string): Promise<boolean> {
  const revealed = await db.match.findFirst({
    where: {
      OR: [
        { userAId: userOneId, userBId: userTwoId },
        { userAId: userTwoId, userBId: userOneId },
      ],
      call: { userARevealed: true, userBRevealed: true },
    },
    select: { id: true },
  });
  return revealed !== null;
}

/**
 * A call as one participant is allowed to see it. They get their own choices
 * and whether BOTH revealed, but never that the other person alone said yes,
 * no, or pop. Those answers are meant to stay private.
 */
export function callForViewer(call: Call, match: { userAId: string }, viewerId: string) {
  const { userARevealed, userBRevealed, userADecision, userBDecision, ...rest } = call;
  const isUserA = match.userAId === viewerId;
  return {
    ...rest,
    iRevealed: isUserA ? userARevealed : userBRevealed,
    bothRevealed: userARevealed && userBRevealed,
    myDecision: isUserA ? userADecision : userBDecision,
  };
}
