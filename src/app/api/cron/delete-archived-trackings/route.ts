import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  // Verify cron secret
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Find trackings archived more than 30 days ago
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const expiredArchive = {
      isArchived: true,
      archivedAt: { lte: thirtyDaysAgo },
    };

    // Funil com número de WhatsApp fica: apagar a linha deixaria a instância viva no
    // provedor, sem dono. A exclusão do número é feita pela tela de Integrações.
    const deletedTrackings = await prisma.tracking.deleteMany({
      where: { ...expiredArchive, whatsappInstance: null },
    });
    const keptWithWhatsApp = await prisma.tracking.count({
      where: { ...expiredArchive, whatsappInstance: { isNot: null } },
    });

    return NextResponse.json({
      success: true,
      deletedCount: deletedTrackings.count,
      keptWithWhatsAppCount: keptWithWhatsApp,
    });
  } catch (error) {
    console.error("Error deleting archived trackings:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
