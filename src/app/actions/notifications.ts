"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";

export async function markAllRead() {
  const u = await requireUser();
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.userId, u.id), eq(notifications.read, false)));
  revalidatePath("/", "layout");
}
export async function markRead(id: number) {
  const u = await requireUser();
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.id, id), eq(notifications.userId, u.id)));
  revalidatePath("/", "layout");
}
