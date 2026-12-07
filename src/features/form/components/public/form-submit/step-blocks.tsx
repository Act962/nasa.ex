"use client";
import { useEffect, useRef, useState } from "react";
import { FormBlockInstance, FieldValue, HandleBlurFunc } from "@/features/form/types";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { FormBlocks } from "@/features/form/lib/form-blocks";
import {
  getCurrentMascot,
  resolveProgressMascots,
} from "@/features/form/lib/progress-mascots";
import { isFillableBlock } from "@/features/form/lib/fillable-blocks";
import { FormSettings } from "@/generated/prisma/client";
import type { FormSettingsTyped } from "@/features/form/types";
import { toast } from "sonner";
import { ProgressMascotIcon } from "./progress-mascot-icon";
import { SubmitButtons } from "./submit-buttons";

type StepBlocksProps = {
  blocks: FormBlockInstance[];
  settings?: FormSettings | FormSettingsTyped | null;
  handleBlur: HandleBlurFunc;
  formErrors: Record<string, string>;
  isLoading: boolean;
  textColor?: string;
  primaryColor?: string;
  primaryBtnStyle: React.CSSProperties;
  showLeadFields: boolean;
  formValsRef: React.MutableRefObject<Record<string, FieldValue>>;
  onBack: () => void;
  onSubmit: () => void;
  submitLabel?: string;
  onStepAdvance?: () => Promise<void> | void;
  /** Sem permissão de edição: o botão de envio não é renderizado (spec 0005, RF-10). */
  readOnly?: boolean;
  /** Campo inválido no envio: abre a etapa dele e rola até ele. */
  fieldToReveal?: { blockId: string; requestedAt: number } | null;
  /** Vendo uma resposta que já existe: anda entre etapas sem exigir preenchimento. */
  freeNavigation?: boolean;
};

const containsBlock = (block: FormBlockInstance, blockId: string): boolean =>
  block.id === blockId ||
  (block.childblocks ?? []).some((child) => containsBlock(child, blockId));

const scrollToFormField = (blockId: string) => {
  document
    .querySelector(`[data-form-field-id="${CSS.escape(blockId)}"]`)
    ?.scrollIntoView({ behavior: "smooth", block: "center" });
};

export function StepBlocks({
  blocks,
  settings,
  handleBlur,
  formErrors,
  isLoading,
  textColor,
  primaryColor,
  primaryBtnStyle,
  showLeadFields,
  formValsRef,
  onBack,
  onSubmit,
  submitLabel,
  onStepAdvance,
  readOnly,
  fieldToReveal,
  freeNavigation = false,
}: StepBlocksProps) {
  const stepMode = ((settings as unknown as { stepMode?: string })?.stepMode ??
    "off") as "off" | "auto" | "manual";
  const nextLabel =
    (settings as unknown as { nextButtonLabel?: string })?.nextButtonLabel ||
    "Próximo";

  const [currentStep, setCurrentStep] = useState(0);
  const [tick, setTick] = useState(0);
  const pendingRevealRef = useRef<string | null>(null);
  // Blocos podem guardar um handleBlur antigo; a etapa ativa vem do ref.
  const currentStepRef = useRef(currentStep);
  currentStepRef.current = currentStep;
  // Etapa aberta pelo "Voltar": não avança sozinha (CEP, prefill e afins chamam
  // handleBlur sem a pessoa mexer). Sai dela pelo "Próximo".
  const autoAdvancePausedStepRef = useRef<number | null>(null);
  // Blur que avança + clique no botão no mesmo toque não pode pular duas etapas.
  const lastAutoAdvanceAtRef = useRef(0);
  const CLICK_AFTER_AUTO_ADVANCE_MS = 500;
  // Prefill dos blocos chama handleBlur na montagem: isso não é a pessoa
  // preenchendo e não pode avançar etapa.
  const hasMountedRef = useRef(false);

  const isRequiredField = (child: FormBlockInstance) => {
    if (!isFillableBlock(child.blockType, FormBlocks[child.blockType]?.blockCategory)) {
      return false;
    }
    const isSignatureGate =
      child.blockType === "SignatureUser" && !!child.attributes?.assigneeUserId;
    return Boolean(child.attributes?.required || isSignatureGate);
  };

  const findMissingRequiredField = (group: FormBlockInstance): string | null => {
    for (const child of group.childblocks ?? []) {
      if (!isRequiredField(child)) continue;
      const fieldValue = formValsRef.current?.[child.id]?.value?.trim();
      if (!fieldValue) return child.id;
    }
    return null;
  };

  const isGroupComplete = (group: FormBlockInstance) =>
    findMissingRequiredField(group) === null;

  // "Voltar" de quem está preenchendo leva direto à etapa anterior mais
  // próxima com obrigatório em branco (e rola até o campo). Sem pendência para
  // trás — ou vendo uma resposta pronta (equipe, link do lead) — volta uma etapa.
  const goBack = () => {
    const activeStep = currentStepRef.current;
    let targetStep = Math.max(activeStep - 1, 0);
    let missingFieldId: string | null = null;
    if (!freeNavigation) {
      for (let stepIndex = activeStep - 1; stepIndex >= 0; stepIndex--) {
        missingFieldId = findMissingRequiredField(blocks[stepIndex]);
        if (missingFieldId) {
          targetStep = stepIndex;
          break;
        }
      }
    }
    pendingRevealRef.current = missingFieldId;
    autoAdvancePausedStepRef.current = targetStep;
    currentStepRef.current = targetStep;
    setCurrentStep(targetStep);
  };

  const isRightAfterAutoAdvance = () =>
    Date.now() - lastAutoAdvanceAtRef.current < CLICK_AFTER_AUTO_ADVANCE_MS;

  const markGroupReached = (groupId: string | undefined) => {
    if (!groupId) return;
    const existing = formValsRef.current["__groupsReached"] as
      | { meta?: { groups?: string[] } }
      | undefined;
    const previous = Array.isArray(existing?.meta?.groups)
      ? existing!.meta!.groups
      : [];
    if (previous.includes(groupId)) return;
    formValsRef.current["__groupsReached"] = {
      value: "",
      meta: { groups: [...previous, groupId] },
    };
  };

  const advanceStep = () => {
    const nextStep = Math.min(currentStepRef.current + 1, blocks.length - 1);
    // Atualiza o ref já: dois blurs seguidos não podem pular duas etapas.
    currentStepRef.current = nextStep;
    autoAdvancePausedStepRef.current = null;
    markGroupReached(blocks[nextStep]?.id);
    onStepAdvance?.();
    setCurrentStep(nextStep);
  };

  // O avanço automático só acontece quando a pessoa termina de preencher a
  // etapa (no blur de um campo dela). Se rodasse a cada render, o "Voltar"
  // para uma etapa já completa (ou sem obrigatórios) pulava de volta ao fim.
  const wrappedHandleBlur: HandleBlurFunc = (key, value) => {
    handleBlur(key, value);
    setTick((previousTick) => previousTick + 1);
    const activeStep = currentStepRef.current;
    const activeGroup = blocks[activeStep];
    if (
      stepMode === "auto" &&
      !freeNavigation &&
      hasMountedRef.current &&
      activeGroup &&
      activeStep < blocks.length - 1 &&
      activeStep !== autoAdvancePausedStepRef.current &&
      containsBlock(activeGroup, key) &&
      // Etapa só com opcionais não avança sozinha: a pessoa sai pelo "Próximo".
      (activeGroup.childblocks ?? []).some(isRequiredField) &&
      isGroupComplete(activeGroup)
    ) {
      lastAutoAdvanceAtRef.current = Date.now();
      advanceStep();
    }
  };

  // Retomada de rascunho no modo automático: volta à etapa mais distante que a
  // pessoa já viu (`__groupsReached` do rascunho), sem passar da primeira com
  // obrigatório em branco. Uma vez, na montagem. Prefill de identificação num
  // form novo não tem `__groupsReached` e não pula nada.
  useEffect(() => {
    // Efeito do pai roda depois dos efeitos de montagem dos blocos (prefill).
    hasMountedRef.current = true;
    if (stepMode !== "auto" || freeNavigation) return;
    const groupsReachedValue = formValsRef.current?.["__groupsReached"] as
      | { meta?: { groups?: unknown } }
      | undefined;
    const reachedGroupIds = Array.isArray(groupsReachedValue?.meta?.groups)
      ? (groupsReachedValue.meta.groups as string[])
      : [];
    const furthestReachedStep = blocks.reduce(
      (furthest, block, index) => (reachedGroupIds.includes(block.id) ? index : furthest),
      -1,
    );
    if (furthestReachedStep <= 0) return;
    const firstIncompleteStep = blocks.findIndex((group) => !isGroupComplete(group));
    const resumeStep =
      firstIncompleteStep === -1
        ? furthestReachedStep
        : Math.min(furthestReachedStep, firstIncompleteStep);
    if (resumeStep <= currentStepRef.current) return;
    currentStepRef.current = resumeStep;
    setCurrentStep(resumeStep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!fieldToReveal) return;
    const targetStep = blocks.findIndex((block) =>
      containsBlock(block, fieldToReveal.blockId),
    );
    if (stepMode === "off" || targetStep === -1 || targetStep === currentStep) {
      scrollToFormField(fieldToReveal.blockId);
      return;
    }
    pendingRevealRef.current = fieldToReveal.blockId;
    setCurrentStep(targetStep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldToReveal]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const blockIdToReveal = pendingRevealRef.current;
    if (blockIdToReveal) {
      pendingRevealRef.current = null;
      scrollToFormField(blockIdToReveal);
      return;
    }
    const scrollContainer = document.querySelector(
      "[data-form-scroll-container]",
    ) as HTMLElement | null;
    if (scrollContainer) {
      scrollContainer.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [currentStep]);

  void tick;

  const allFillableChildren = blocks
    .flatMap((block) => block.childblocks ?? [])
    .filter((child) =>
      isFillableBlock(child.blockType, FormBlocks[child.blockType]?.blockCategory),
    );
  const totalFields = allFillableChildren.length;
  const filledFields = allFillableChildren.filter((child) => {
    const fieldValue = formValsRef.current?.[child.id]?.value?.trim();
    return Boolean(fieldValue);
  }).length;
  const progressPct =
    totalFields > 0 ? Math.round((filledFields / totalFields) * 100) : 0;

  const mascots = resolveProgressMascots(
    (settings as unknown as { progressMascots?: unknown })?.progressMascots,
  );
  const currentMascot = getCurrentMascot(mascots, progressPct);

  const ProgressHeader = (
    <div className="w-full mx-auto flex flex-col gap-1.5 px-1 xl:flex-row xl:items-center xl:justify-between xl:gap-3">
      <span className="text-[11px] xl:text-xs text-muted-foreground/80 shrink-0">
        {stepMode === "off"
          ? `${filledFields} de ${totalFields} campos`
          : `Passo ${currentStep + 1} de ${blocks.length}`}
      </span>
      <div className="flex items-center gap-2 flex-1 w-full xl:max-w-[60%]">
        <div className="relative h-1.5 flex-1 rounded-full bg-foreground/10 overflow-visible">
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ease-out"
            style={{
              width: `${progressPct}%`,
              backgroundColor: primaryColor || "hsl(var(--primary))",
            }}
          />
          <ProgressMascotIcon mascot={currentMascot} progressPct={progressPct} />
        </div>
        <span
          className="text-[11px] font-medium tabular-nums shrink-0"
          style={{ color: textColor || undefined }}
          title={`${filledFields} de ${totalFields} campos preenchidos`}
        >
          {progressPct}%
        </span>
      </div>
    </div>
  );

  if (stepMode === "off") {
    return (
      <>
        {ProgressHeader}
        {blocks.map((block) => {
          const BlockFormComponent = FormBlocks[block.blockType].formComponent;
          return (
            <BlockFormComponent
              key={block.id}
              blockInstance={block}
              handleBlur={wrappedHandleBlur}
              formErrors={formErrors}
              settings={settings}
            />
          );
        })}
        {!readOnly && (
          <SubmitButtons
            showLeadFields={showLeadFields}
            isLoading={isLoading}
            onBack={onBack}
            onSubmit={onSubmit}
            textColor={textColor}
            primaryColor={primaryColor}
            primaryBtnStyle={primaryBtnStyle}
            submitLabel={submitLabel}
          />
        )}
      </>
    );
  }

  const currentBlock = blocks[currentStep];
  const isLastStep = currentStep === blocks.length - 1;
  const canAdvance = freeNavigation || isGroupComplete(currentBlock);

  if (!currentBlock) return null;

  return (
    <>
      {ProgressHeader}
      {blocks.map((block, index) => {
        const BlockFormComponent = FormBlocks[block.blockType].formComponent;
        const isVisible = index === currentStep;
        return (
          <div
            key={block.id}
            style={{ display: isVisible ? undefined : "none" }}
            aria-hidden={!isVisible}
          >
            <BlockFormComponent
              blockInstance={block}
              handleBlur={wrappedHandleBlur}
              formErrors={formErrors}
              settings={settings}
            />
          </div>
        );
      })}

      <div className="w-full mx-auto flex flex-col-reverse xl:flex-row justify-between gap-3 xl:gap-4">
        {currentStep > 0 ? (
          <Button
            variant="outline"
            className="w-full xl:w-auto bg-transparent border-primary/20"
            style={{
              color: textColor || undefined,
              borderColor: primaryColor || undefined,
            }}
            onClick={goBack}
          >
            Voltar
          </Button>
        ) : (
          showLeadFields && (
            <Button
              variant="outline"
              className="w-full xl:w-auto bg-transparent border-primary/20"
              style={{
                color: textColor || undefined,
                borderColor: primaryColor || undefined,
              }}
              onClick={onBack}
            >
              Voltar
            </Button>
          )
        )}

        {isLastStep ? (
          <Button
            data-form-submit
            className="w-full xl:flex-1"
            disabled={isLoading}
            style={primaryBtnStyle}
            onClick={() => {
              if (isRightAfterAutoAdvance()) return;
              onSubmit();
            }}
          >
            {isLoading && <Spinner className="mr-2 size-4" />}
            {submitLabel ?? "Enviar"}
          </Button>
        ) : (
          // No modo automático o botão também aparece: é o caminho para sair de
          // uma etapa sem obrigatórios e para seguir depois de usar o "Voltar".
          <Button
              className="w-full xl:flex-1"
              aria-disabled={!canAdvance}
              style={{
                ...primaryBtnStyle,
                opacity: canAdvance ? 1 : 0.5,
                cursor: canAdvance ? undefined : "not-allowed",
              }}
              onClick={() => {
                if (isRightAfterAutoAdvance()) return;
                if (canAdvance) {
                  advanceStep();
                  return;
                }
                const signatureGate = (currentBlock.childblocks ?? []).find(
                  (child) => {
                    if (child.blockType !== "SignatureUser") return false;
                    if (!child.attributes?.assigneeUserId) return false;
                    const fieldValue = formValsRef.current?.[child.id]?.value?.trim();
                    return !fieldValue;
                  },
                );
                if (signatureGate) {
                  toast.error(
                    `Você não é autorizado a assinar esse campo. Aguardando ${
                      (signatureGate.attributes as { assigneeName?: string })
                        ?.assigneeName ?? "o responsável"
                    }.`,
                  );
                }
              }}
            >
              {nextLabel}
            </Button>
        )}
      </div>
    </>
  );
}
