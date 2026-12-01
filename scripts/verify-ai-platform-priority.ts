/**
 * Verificação da spec 0154 (IA da plataforma: prioridade e circuit breaker), CA-1 a CA-6.
 *
 * Não chama provedor nenhum e não usa o banco: a linha de configuração é simulada e as chaves são falsas.
 *
 *   pnpm tsx --require ./scripts/_setup-server-only.cjs scripts/verify-ai-platform-priority.ts
 */

process.env.OPENAI_API_KEY = "sk-test-openai-0000000000000000";
process.env.ANTHROPIC_API_KEY = "sk-ant-test-0000000000000000000";
delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
delete process.env.GEMINI_API_KEY;

import prisma from "../src/lib/prisma";
import { invalidatePlatformAiSettings } from "../src/features/ia/lib/router/platform-ai-settings";
import { pickPlatformModel, tierForModelId } from "../src/features/ia/lib/router/pick-platform-model";
import { isCircuitOpen, recordAiFailure, recordAiSuccess, resetCircuit } from "../src/features/ia/lib/router/circuit-breaker";

let failures = 0;

function check(name: string, passed: boolean, detail: string) {
  if (!passed) failures += 1;
  console.log(`[${passed ? "PASS" : "FAIL"}] ${name} — ${detail}`);
}

let fakeProviderOrder: string[] = [];
Object.defineProperty(prisma, "routerPaymentSettings", {
  configurable: true,
  value: {
    findFirst: async () => ({ aiProviderOrder: fakeProviderOrder, openaiApiKeyCipher: null, anthropicApiKeyCipher: null, googleApiKeyCipher: null }),
  },
});

function useProviderOrder(providerOrder: string[]) {
  fakeProviderOrder = providerOrder;
  invalidatePlatformAiSettings();
}

const realNow = Date.now;
let clockOffsetMs = 0;
Date.now = () => realNow() + clockOffsetMs;

const availabilityError = Object.assign(new Error("Overloaded"), { statusCode: 529 });
const validationError = Object.assign(new Error("Invalid request: messages must not be empty"), { statusCode: 400 });
const anthropicScope = { organizationId: null, provider: "anthropic" };

async function main() {
  useProviderOrder([]);
  const withoutConfig = await pickPlatformModel({ provider: "openai", modelId: "gpt-4o-mini" });
  check("CA-1", withoutConfig?.provider === "openai" && withoutConfig.modelId === "gpt-4o-mini", `sem configuração → ${withoutConfig?.provider}/${withoutConfig?.modelId}`);

  useProviderOrder(["anthropic", "openai"]);
  const anthropicFirst = await pickPlatformModel({ provider: "openai", modelId: "gpt-4o-mini" });
  check("CA-2", anthropicFirst?.provider === "anthropic" && anthropicFirst.modelId === "claude-haiku-4-5", `Anthropic na frente → ${anthropicFirst?.provider}/${anthropicFirst?.modelId}`);

  for (let attempt = 0; attempt < 3; attempt += 1) recordAiFailure(anthropicScope, availabilityError);
  check("CA-4", isCircuitOpen(anthropicScope), "3 falhas de disponibilidade em 60 s abrem o breaker");

  const withBreakerOpen = await pickPlatformModel({ provider: "openai", modelId: "gpt-4o-mini" });
  check("CA-3", withBreakerOpen?.provider === "openai" && withBreakerOpen.modelId === "gpt-4o-mini", `breaker aberto → ${withBreakerOpen?.provider}/${withBreakerOpen?.modelId}`);

  clockOffsetMs = 61_000;
  const isHalfOpenAfterWait = !isCircuitOpen(anthropicScope);
  const halfOpenChoice = await pickPlatformModel({ provider: "openai", modelId: "gpt-4o-mini" });
  recordAiSuccess(anthropicScope);
  check(
    "CA-5",
    isHalfOpenAfterWait && halfOpenChoice?.provider === "anthropic" && !isCircuitOpen(anthropicScope),
    "depois da espera a Anthropic é testada de novo e o sucesso fecha o breaker",
  );

  resetCircuit(anthropicScope);
  for (let attempt = 0; attempt < 5; attempt += 1) recordAiFailure(anthropicScope, validationError);
  check("CA-6", !isCircuitOpen(anthropicScope), "erro 400 de validação não conta para o breaker");

  check(
    "Níveis",
    tierForModelId("gpt-4.1-nano") === "FAST" && tierForModelId("gpt-4o-mini") === "SMART" && tierForModelId("gpt-4o") === "DEEP" && tierForModelId("claude-haiku-4-5-20251001") === "SMART",
    "nano = rápido, mini/haiku = esperto, 4o = profundo",
  );

  useProviderOrder(["openai"]);
  const disabledAnthropic = await pickPlatformModel({ provider: "anthropic", modelId: "claude-haiku-4-5-20251001" });
  check("IA desligada", disabledAnthropic?.provider === "openai", `Anthropic desligada no Admin → ${disabledAnthropic?.provider}/${disabledAnthropic?.modelId}`);

  console.log(failures === 0 ? "\nTudo certo." : `\n${failures} verificação(ões) falharam.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
