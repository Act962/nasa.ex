import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ClientGroupError, createClientGroup, readClientGroupConfig } from "@/features/orbita-internal/lib/client-group";

// Endereço interno da ÓRBITA HUB (spec 0159, RF-11): chamado com { "leadId": "...", "groupName"?: "..." }
// e o grupo do WhatsApp com o cliente é criado. O segredo vai no caminho porque o passo HTTP não manda cabeçalho (D-7).

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ secret: string }>;
}

function isSameSecret(received: string, expected: string): boolean {
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer);
}

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function POST(request: NextRequest, { params }: RouteParams) {
  const config = readClientGroupConfig();
  const { secret } = await params;
  if (!config || !isSameSecret(secret, config.secret)) return notFound();

  // O passo HTTP pode mandar o JSON como texto puro: lê o texto e interpreta.
  let leadId: unknown;
  let groupName: unknown;
  try {
    ({ leadId, groupName } = JSON.parse(await request.text()) as { leadId?: unknown; groupName?: unknown });
  } catch {
    return NextResponse.json({ error: "Corpo precisa ser JSON com leadId" }, { status: 400 });
  }
  if (typeof leadId !== "string" || !leadId.trim()) {
    return NextResponse.json({ error: "Informe o leadId" }, { status: 400 });
  }

  try {
    const result = await createClientGroup({
      config,
      leadId: leadId.trim(),
      groupName: typeof groupName === "string" ? groupName : null,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ClientGroupError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[client-group]", error);
    return NextResponse.json({ error: "Erro ao criar o grupo" }, { status: 500 });
  }
}
