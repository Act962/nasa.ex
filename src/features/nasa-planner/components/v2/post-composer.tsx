"use client";

import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";
import { emitTourResult } from "@/features/tour/store";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { usePlannerPost } from "../../hooks/use-planner-calendar";
import { usePlannerWeekdayThemes } from "../../hooks/use-planner-weekly-script";
import { useCreatePlannerClientPost, useDeletePlannerPostV2, useUpdatePlannerPostV2 } from "../../hooks/use-planner-planning";
import { usePlannerPublishGroup, useSetPlannerGroupAccounts } from "../../hooks/use-planner-publish-group";
import { PublishGroupBar } from "./publish-group-bar";
import { ComposerScriptStep, type ScriptStepValues } from "./composer-script-step";
import { ComposerCreationStep } from "./composer-creation-step";
import { ComposerScheduleStep } from "./composer-schedule-step";
import { ReviewPanel } from "./review-panel";
import { POST_TYPE_META } from "./planner-v2-utils";
import type { ComposerRequest, PlannerClient } from "./planner-v2-types";

/** Criador do Planner v2 (spec 0058, RF-10): Roteiro → Criação → Revisão → Programação. Gaveta de baixo no celular. */

type ComposerStep = "script" | "creation" | "review" | "schedule";

const STEPS: Array<{ value: ComposerStep; label: string }> = [
  { value: "script", label: "Roteiro" },
  { value: "creation", label: "Criação" },
  { value: "review", label: "Revisão" },
  { value: "schedule", label: "Programação" },
];

function stepForStatus(status: string): ComposerStep {
  if (status === "PENDING_APPROVAL" || status === "CHANGES_REQUESTED") return "review";
  if (["APPROVED", "SCHEDULED", "PUBLISHING", "PUBLISHED", "FAILED"].includes(status)) return "schedule";
  return "creation";
}

function ComposerBody({ request, clients, onClose }: { request: ComposerRequest; clients: PlannerClient[]; onClose: () => void }) {
  const [postId, setPostId] = useState<string | null>(request.mode === "edit" ? request.postId : null);
  const [chosenStep, setChosenStep] = useState<ComposerStep | null>(request.mode === "create" ? "script" : null);
  const { post, permissions, isLoading } = usePlannerPost(postId);
  const { themes: weekdayThemes } = usePlannerWeekdayThemes();
  const createPost = useCreatePlannerClientPost();
  const updatePost = useUpdatePlannerPostV2();
  const deletePost = useDeletePlannerPostV2();
  const setGroupAccounts = useSetPlannerGroupAccounts();
  const { groupPosts, isLoading: isLoadingGroup } = usePlannerPublishGroup(postId, { enabled: Boolean(post?.publishGroupId) });
  const [deleteScope, setDeleteScope] = useState<"post" | "group">("post");
  const { data: activeOrganization, isPending: isLoadingActiveOrganization } = authClient.useActiveOrganization();
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const step = chosenStep ?? (post ? stepForStatus(post.status) : "script");
  const intendedAt = request.mode === "create" ? request.intendedAt : undefined;

  const isWaitingDefaultClient = !postId && request.mode === "create" && !request.organizationId && isLoadingActiveOrganization;
  if (isWaitingDefaultClient || (postId && (isLoading || isLoadingGroup || !post || !permissions))) {
    return (
      <div className="grid h-80 place-items-center">
        <DialogTitle className="sr-only">Carregando conteúdo</DialogTitle>
        <OrbitaSpinner className="size-6" />
      </div>
    );
  }

  const creatableClients = clients.filter((client) => client.permissions.canCreate);
  // Sem cliente pedido, o conteúdo novo nasce na empresa em que a pessoa está trabalhando.
  const defaultClientId = (creatableClients.find((client) => client.id === activeOrganization?.id) ?? creatableClients[0])?.id ?? "";
  const initialOrganizationId = (request.mode === "create" && request.organizationId) || defaultClientId;
  // Post novo já nasce com o tema fixo do dia da semana como objetivo (spec 0067).
  const defaultObjective = intendedAt ? (weekdayThemes.find((theme) => theme.organizationId === initialOrganizationId && theme.weekday === intendedAt.getDay())?.theme ?? "") : "";
  const isInGroup = Boolean(post?.publishGroupId) && groupPosts.length > 1;
  const groupAccountIds = groupPosts.map((groupPost) => groupPost.targetIgAccountId).filter((accountId): accountId is string => Boolean(accountId));
  const savedAccountIds = isInGroup ? groupAccountIds : post?.targetIgAccountId ? [post.targetIgAccountId] : [];
  const isLockedGroupPost = (groupPost: (typeof groupPosts)[number]) => groupPost.status === "PUBLISHED" || groupPost.status === "PUBLISHING";
  const unpublishedGroupCount = groupPosts.filter((groupPost) => !isLockedGroupPost(groupPost)).length;
  const lockedAccountIds = groupPosts
    .filter(isLockedGroupPost)
    .map((groupPost) => groupPost.targetIgAccountId)
    .filter((accountId): accountId is string => Boolean(accountId));
  const scriptInitialValues: ScriptStepValues = post
    ? {
        organizationId: post.organizationId,
        type: post.type,
        title: post.title ?? "",
        script: post.script ?? "",
        objective: post.objective ?? "",
        cta: post.cta ?? "",
        pillarId: post.pillarId,
        targetNetworks: post.targetNetworks.filter((network): network is "INSTAGRAM" | "FACEBOOK" => network === "INSTAGRAM" || network === "FACEBOOK"),
        targetIgAccountIds: savedAccountIds,
        targetFbPageId: post.targetFbPageId,
        formats: [post.type],
        generatedByFormat: {},
      }
    : {
        organizationId: initialOrganizationId,
        type: request.mode === "create" ? request.type : "STATIC",
        title: (request.mode === "create" && request.title) || "",
        script: "",
        objective: defaultObjective,
        cta: "",
        pillarId: null,
        targetNetworks: ["INSTAGRAM"],
        targetIgAccountIds: [],
        targetFbPageId: null,
        formats: [request.mode === "create" ? request.type : "STATIC"],
        generatedByFormat: {},
      };

  const saveScript = (values: ScriptStepValues) => {
    const sharedFields = {
      type: values.type,
      title: values.title || undefined,
      script: values.script || undefined,
      objective: values.objective || undefined,
      cta: values.cta || undefined,
      pillarId: values.pillarId ?? undefined,
      targetNetworks: values.targetNetworks,
      targetFbPageId: values.targetFbPageId ?? undefined,
    };
    const accountIds = values.targetNetworks.includes("INSTAGRAM") ? values.targetIgAccountIds : [];
    const showError = (error: Error) => toast.error(error.message);
    if (post) {
      const hasAccountSetChange = accountIds.length !== savedAccountIds.length || accountIds.some((accountId) => !savedAccountIds.includes(accountId));
      const changesGroup = hasAccountSetChange && accountIds.length > 0 && (isInGroup || accountIds.length > 1);
      // Post comum com uma conta: a conta vai junto dos outros campos. Grupo: as contas mudam por `setAccounts` (spec 0074, RF-3).
      const singleAccountField = !isInGroup && accountIds.length <= 1 ? { targetIgAccountId: accountIds[0] ?? null } : {};
      updatePost.mutate(
        { postId: post.id, ...sharedFields, ...singleAccountField },
        {
          onSuccess: () => {
            if (!changesGroup) {
              setChosenStep("creation");
              return;
            }
            setGroupAccounts.mutate(
              { postId: post.id, instagramAccountIds: accountIds },
              {
                onSuccess: ({ postId: openPostId }) => {
                  if (openPostId) setPostId(openPostId);
                  toast.success(accountIds.length > 1 ? `Conteúdo em ${accountIds.length} contas.` : "Conteúdo em uma conta só.");
                  setChosenStep("creation");
                },
                onError: showError,
              },
            );
          },
          onError: showError,
        },
      );
      return;
    }
    // Vários formatos (spec 0063, RF-4): cada um vira um rascunho; o primeiro segue aberto no criador.
    const [primaryFormat, ...extraFormats] = values.formats.length ? values.formats : [values.type];
    const draftFieldsFor = (format: typeof primaryFormat) => {
      const generated = values.generatedByFormat[format];
      return format === primaryFormat
        ? { caption: generated?.caption || undefined, hashtags: generated?.hashtags }
        : { title: generated?.title || values.title || undefined, script: generated?.script || undefined, caption: generated?.caption || undefined, hashtags: generated?.hashtags };
    };
    createPost.mutate(
      {
        organizationId: values.organizationId,
        ...sharedFields,
        targetIgAccountIds: accountIds,
        type: primaryFormat,
        ...draftFieldsFor(primaryFormat),
        intendedAt,
        momentKey: request.mode === "create" ? request.momentKey : undefined,
      },
      {
        onSuccess: async ({ post: createdPost }) => {
          for (const format of extraFormats) {
            await createPost
              .mutateAsync({ organizationId: values.organizationId, ...sharedFields, targetIgAccountIds: accountIds, type: format, ...draftFieldsFor(format), intendedAt })
              .catch((error: Error) => toast.error(error.message || `Não deu para criar o ${POST_TYPE_META[format].label}.`));
          }
          if (extraFormats.length > 0) toast.success(`${extraFormats.length + 1} rascunhos criados. Os outros estão em Rascunhos.`);
          else if (accountIds.length > 1) toast.success(`Conteúdo criado para ${accountIds.length} contas.`);
          setPostId(createdPost.id);
          setChosenStep("creation");
          emitTourResult({ kind: GUIDE_RESULT_KINDS.plannerPostCreated });
        },
        onError: (error) => toast.error(error.message || "Não deu para criar o post."),
      },
    );
  };

  return (
    <>
      <div className="flex h-16 items-center gap-2 border-b border-line pr-14 pl-4">
        <DialogTitle className="mr-auto truncate text-base font-bold">
          {post ? post.title || POST_TYPE_META[post.type].label : "Novo conteúdo"}
        </DialogTitle>
        {post && permissions?.canEdit && post.status !== "PUBLISHING" && (
          <button
            type="button"
            aria-label="Excluir post"
            onClick={() => {
              setDeleteScope("post");
              setIsConfirmingDelete(true);
            }}
            className="grid size-8 flex-none place-items-center rounded-full bg-knob text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="size-4" />
          </button>
        )}
        {post && (
          <ConfirmDialog
            isOpen={isConfirmingDelete}
            isDangerous
            isLoading={deletePost.isPending}
            title={
              deleteScope === "group"
                ? `Excluir "${post.title || POST_TYPE_META[post.type].label}" em todas as contas?`
                : `Excluir "${post.title || POST_TYPE_META[post.type].label}"${isInGroup ? " só nesta conta" : ""}?`
            }
            description={
              deleteScope === "group"
                ? "O conteúdo é apagado em todas as contas do grupo e não dá para desfazer. O que já foi publicado continua no Planner e na rede social."
                : post.status === "PUBLISHED"
                ? "O roteiro, a mídia, a legenda e os números deste post saem do Planner e não dá para desfazer. O que já foi publicado continua na rede social."
                : post.status === "SCHEDULED"
                  ? "Este post está programado: ao excluir, ele não será publicado. O roteiro, a mídia e a legenda são apagados e não dá para desfazer."
                  : "O roteiro, a mídia e a legenda deste post são apagados e não dá para desfazer."
            }
            confirmText={deleteScope === "group" ? "Excluir em todas" : "Excluir post"}
            onCancel={() => setIsConfirmingDelete(false)}
            onConfirm={() =>
              deletePost.mutate(
                { postId: post.id, scope: deleteScope },
                {
                  onSuccess: ({ keptCount }) => {
                    toast.success(keptCount > 0 ? "Excluído. O que já foi publicado ficou." : "Post excluído.");
                    onClose();
                  },
                  onError: (error) => {
                    setIsConfirmingDelete(false);
                    toast.error(error.message);
                  },
                },
              )
            }
          />
        )}
      </div>
      {post && isInGroup && (
        <PublishGroupBar
          groupPosts={groupPosts}
          openPostId={post.id}
          client={clients.find((client) => client.id === post.organizationId)}
          canEdit={Boolean(permissions?.canEdit)}
          onOpenPost={setPostId}
          onDeleteGroup={() => {
            setDeleteScope("group");
            setIsConfirmingDelete(true);
          }}
        />
      )}
      <nav className="scroll-hidden-x flex gap-1.5 overflow-x-auto px-4 py-3 max-sm:grid max-sm:grid-cols-4 max-sm:gap-1 max-sm:px-2 max-sm:py-2">
        {STEPS.map((stepOption, stepIndex) => {
          const isDone = STEPS.findIndex((candidate) => candidate.value === step) > stepIndex;
          return (
            <button
              key={stepOption.value}
              type="button"
              disabled={!post && stepOption.value !== "script"}
              onClick={() => setChosenStep(stepOption.value)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm disabled:opacity-40 max-sm:flex-col max-sm:gap-0.5 max-sm:rounded-[14px] max-sm:px-1 max-sm:text-[11px]",
                step === stepOption.value ? "bg-panel font-semibold" : "text-muted-foreground",
              )}
            >
              <span className={cn("grid size-5 place-items-center rounded-full bg-panel text-[11px]", isDone && "bg-success text-background")}>
                {isDone ? <Check className="size-3" /> : stepIndex + 1}
              </span>
              {stepOption.label}
            </button>
          );
        })}
      </nav>
      <div className="max-h-[calc(100dvh-10rem)] overflow-y-auto sm:max-h-[70vh]">
        {step === "script" && (
          <ComposerScriptStep
            clients={clients}
            initialValues={scriptInitialValues}
            isClientLocked={Boolean(post)}
            isCreating={!post}
            key={post?.id ?? "new"}
            isSaving={createPost.isPending || updatePost.isPending || setGroupAccounts.isPending}
            lockedAccountIds={lockedAccountIds}
            submitLabel={post ? "Salvar e continuar" : "Criar e continuar"}
            onSubmit={saveScript}
          />
        )}
        {step === "creation" && post && permissions && (
          <ComposerCreationStep post={post} canEdit={permissions.canEdit} onContinue={() => setChosenStep("review")} />
        )}
        {step === "review" && post && permissions && (
          <ReviewPanel
            post={post}
            permissions={permissions}
            groupPosts={isInGroup ? groupPosts : []}
            client={clients.find((client) => client.id === post.organizationId)}
            onApproved={() => setChosenStep("schedule")}
          />
        )}
        {step === "schedule" && post && permissions && (
          <ComposerScheduleStep post={post} canSchedule={permissions.canSchedule} initialDate={intendedAt} groupAccountCount={isInGroup ? unpublishedGroupCount : 1} />
        )}
      </div>
    </>
  );
}

export function PostComposer({ request, clients, onClose }: { request: ComposerRequest | null; clients: PlannerClient[]; onClose: () => void }) {
  return (
    <Dialog open={Boolean(request)} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="gap-0 sm:max-w-4xl overflow-hidden p-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[26px] max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[env(safe-area-inset-bottom)] max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=open]:zoom-in-100 sm:rounded-[22px]">
        {request && (
          <ComposerBody
            key={request.mode === "edit" ? request.postId : `create-${request.type}-${request.intendedAt?.toISOString() ?? ""}`}
            request={request}
            clients={clients}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
