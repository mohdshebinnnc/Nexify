import { prisma } from "./prisma";

export async function initDb() {
  // With Prisma, tables are managed via `prisma db push` or migrations.
  // This is a no-op kept for backward compatibility with the init-db route.
}

export async function saveAnalysis(
  mode: string,
  language: string,
  code: string,
  result: string,
  userId?: string
) {
  try {
    await prisma.analysisHistory.create({
      data: { mode, language, code, result, userId: userId || null },
    });
  } catch (error) {
    console.error("Failed to save analysis:", error);
  }
}

export async function getHistory(limit = 20, userId?: string) {
  const where = userId ? { userId } : {};
  return prisma.analysisHistory.findMany({
    where,
    select: { id: true, mode: true, language: true, code: true, result: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

export async function deleteHistoryItem(id: number, userId?: string) {
  if (userId) {
    await prisma.analysisHistory.deleteMany({ where: { id, userId } });
  } else {
    await prisma.analysisHistory.delete({ where: { id } });
  }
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
