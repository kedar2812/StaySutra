"use server";

import { z } from "zod";
import { authorize, currentSessionId, hashPassword, logActivity, verifyPassword } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { run, UserError } from "@/lib/server/action";
import { rateLimit } from "@/lib/server/rate-limit";
import { MIN_PASSWORD, passwordProblem } from "@/lib/password";

/** Your own account. Every action here works on the signed-in person only. */

export async function saveName(name: string) {
  return run(async () => {
    const me = await authorize();
    const v = z.object({ name: z.string().trim().min(2, "Give your name").max(60) }).parse({ name });
    await db.user.update({ where: { id: me.id }, data: v });
  });
}

export async function changePassword(input: { current: string; next: string }) {
  return run(async () => {
    const me = await authorize();
    const v = z
      .object({
        current: z.string().min(1, "Enter your current password").max(200),
        next: z.string().min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters`).max(200),
      })
      .parse(input);
    // Someone at an unlocked laptop must not get to guess the current one.
    if (!rateLimit(`changepw:${me.id}`, 8, 15 * 60_000)) throw new UserError("Too many attempts. Wait a few minutes and try again.");
    const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: me.id }, select: { passwordHash: true } });
    if (!(await verifyPassword(passwordHash, v.current))) throw new UserError("Your current password isn’t right.");
    if (v.next === v.current) throw new UserError("That is the password you already have.");
    const problem = passwordProblem(v.next, [me.email, me.name]);
    if (problem) throw new UserError(problem);
    await db.$transaction([
      db.user.update({ where: { id: me.id }, data: { passwordHash: await hashPassword(v.next) } }),
      // Every other device, and any password link still unused, stops working.
      db.session.deleteMany({ where: { userId: me.id, id: { not: await currentSessionId() } } }),
      db.userToken.deleteMany({ where: { userId: me.id, usedAt: null } }),
    ]);
    await logActivity(me, "user.password", "User", me.id, `${me.name} changed their password`);
  });
}

export async function signOutOthers() {
  return run(async () => {
    const me = await authorize();
    const { count } = await db.session.deleteMany({ where: { userId: me.id, id: { not: await currentSessionId() } } });
    await logActivity(me, "user.signout", "User", me.id, `${me.name} signed out of ${count} other ${count === 1 ? "device" : "devices"}`);
    return count;
  });
}
