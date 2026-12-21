import { Prisma } from "@prisma/client";
import { refCode } from "@/lib/validation";

/**
 * Saves something under a new reference number, and tries another number when
 * that one is taken. Four digits a month is short enough to read out and short
 * enough to repeat, so a clash is ordinary and must never cost an enquiry.
 */
export async function withRefCode<T>(prefix: string, save: (code: string) => Promise<T>, tries = 12): Promise<{ code: string; row: T }> {
  for (let i = 1; ; i++) {
    const code = refCode(prefix);
    try {
      return { code, row: await save(code) };
    } catch (e) {
      const taken = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && String(e.meta?.target).includes("refCode");
      if (!taken || i >= tries) throw e;
    }
  }
}
