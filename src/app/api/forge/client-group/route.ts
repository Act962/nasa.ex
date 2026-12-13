import { NextResponse, type NextRequest } from "next/server";
import { WEBHOOK_SIGNATURE_HEADER } from "@/modules/webhooks";
import { recordContractWhatsappGroup } from "@/features/forge/server/contract-whatsapp-group";

// Aviso do n8n depois de criar (ou não conseguir criar) o grupo do WhatsApp do contrato (spec 0179, F2).

export const dynamic = "force-dynamic";

const ENDPOINT_HEADER = "X-Orbita-Endpoint";

export async function POST(request: NextRequest) {
  try {
    const result = await recordContractWhatsappGroup({
      endpointId: request.headers.get(ENDPOINT_HEADER),
      signatureHeader: request.headers.get(WEBHOOK_SIGNATURE_HEADER),
      rawBody: await request.text(),
    });
    return NextResponse.json(result.body, { status: result.httpStatus });
  } catch (error) {
    console.error("[forge/client-group]", error);
    return NextResponse.json({ error: "Erro ao registrar o grupo" }, { status: 500 });
  }
}
