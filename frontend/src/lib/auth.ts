import { auth } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { db, jobOrders, users } from "@/db";

export type AppUser = typeof users.$inferSelect;
export type JobOrder = typeof jobOrders.$inferSelect;

/**
 * Protects the current route/action via Clerk and loads the corresponding DB user record.
 */
export async function getCurrentUserWithRole(): Promise<{
  userId: string;
  user: AppUser | null;
}> {
  const { userId } = await auth.protect();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return { userId, user: user ?? null };
}

/**
 * Verifies that the given user owns the target job_order (either as jeweller or karigar).
 * Throws an Error with status-friendly message if not found or unauthorized.
 */
export async function assertOrderAccess(
  orderId: string,
  userId: string,
  requiredRole?: "JEWELLER" | "KARIGAR"
): Promise<JobOrder> {
  const [order] = await db
    .select()
    .from(jobOrders)
    .where(eq(jobOrders.id, orderId))
    .limit(1);

  if (!order) {
    throw new Error("NOT_FOUND: Job order does not exist");
  }

  const isJeweller = order.jewellerId === userId;
  const isKarigar = order.karigarId === userId;

  if (!isJeweller && !isKarigar) {
    throw new Error("FORBIDDEN: You do not have access to this job order");
  }

  if (requiredRole === "JEWELLER" && !isJeweller) {
    throw new Error("FORBIDDEN: Jeweller role required for this action");
  }

  if (requiredRole === "KARIGAR" && !isKarigar) {
    throw new Error("FORBIDDEN: Karigar role required for this action");
  }

  return order;
}
