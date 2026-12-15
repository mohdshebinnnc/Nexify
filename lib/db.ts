import { prisma } from "./prisma";

/**
 * Persist a completed analysis. Failures are logged, never thrown: a database
 * outage must not break the AI answer the user has already received.
 */
export async function saveAnalysis(
  mode: string,
  language: string,
  code: string,
  result: string,
  userId: string
) {
  try {
    await prisma.analysisHistory.create({
      data: { mode, language, code, result, userId },
    });
  } catch (error) {
    console.error("[db] Failed to save analysis:", error);
  }
}

/** A user's most recent analyses. Always scoped to one user. */
export async function getHistory(userId: string, limit = 20) {
  return prisma.analysisHistory.findMany({
    where: { userId },
    select: { id: true, mode: true, language: true, code: true, result: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

/** Delete one of the user's own entries. Returns false if nothing matched. */
export async function deleteHistoryItem(id: number, userId: string): Promise<boolean> {
  const { count } = await prisma.analysisHistory.deleteMany({ where: { id, userId } });
  return count > 0;
}

export async function getDashboardStats(userId: string) {
  const [totalAnalyses, byMode, byLanguage, recentActivity, totalShared] =
    await Promise.all([
      prisma.analysisHistory.count({ where: { userId } }),
      prisma.analysisHistory.groupBy({
        by: ["mode"],
        where: { userId },
        _count: { mode: true },
        orderBy: { _count: { mode: "desc" } },
      }),
      prisma.analysisHistory.groupBy({
        by: ["language"],
        where: { userId },
        _count: { language: true },
        orderBy: { _count: { language: "desc" } },
      }),
      prisma.analysisHistory.findMany({
        where: { userId },
        select: { id: true, mode: true, language: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.sharedSnippet.count({ where: { userId } }),
    ]);

  return {
    totalAnalyses,
    byMode: byMode.map((r: { mode: string; _count: { mode: number } }) => ({ mode: r.mode, count: r._count.mode })),
    byLanguage: byLanguage.map((r: { language: string; _count: { language: number } }) => ({ language: r.language, count: r._count.language })),
    recentActivity,
    totalShared,
  };
}

export async function saveSharedSnippet(
  id: string,
  mode: string,
  language: string,
  code: string,
  result: string,
  userId?: string
) {
  await prisma.sharedSnippet.create({
    data: { id, mode, language, code, result, userId: userId || null },
  });
}

export async function getSharedSnippet(id: string) {
  return prisma.sharedSnippet.findUnique({
    where: { id },
    select: { id: true, mode: true, language: true, code: true, result: true, createdAt: true },
  });
}

/** Lightweight connectivity check for /api/health. */
export async function pingDatabase(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    console.error("[db] Health check failed:", error);
    return false;
  }
}
