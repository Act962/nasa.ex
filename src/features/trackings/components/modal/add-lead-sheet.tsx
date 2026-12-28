"use client";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from "@/components/ui/input-group";

import {
  CheckIcon,
  ChevronDownIcon,
  Mail,
  PlusIcon,
  UserRoundPlus,
} from "lucide-react";

import { Label } from "@/components/ui/label";

import { useForm, Controller } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useStatus } from "@/features/status/hooks/use-status";
import { Skeleton } from "@/components/ui/skeleton";

import { useTags } from "@/features/tags/hooks/use-tags";
import { useCanCreateTags } from "@/features/tags/hooks/use-can-create-tags";
import { useCreateTag } from "@/features/tags/hooks/use-tag";
import {
  Tags,
  TagsContent,
  TagsEmpty,
  TagsGroup,
  TagsInput,
  TagsItem,
  TagsList,
  TagsTrigger,
  TagsValue,
} from "@/components/ui/shadcn-io/tags";

import { useState, useEffect } from "react";
import { FieldError } from "@/components/ui/field";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { useSpacePointCtx } from "@/features/space-point/components/space-point-provider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { countries } from "@/types/some";
import { normalizePhone, phoneMask } from "@/utils/format-phone";
import { Switch } from "@/components/ui/switch-variable";
import { useOrgProjects } from "@/features/org-projects/hooks/use-org-projects";
import { useQueryTrackings } from "@/features/trackings/hooks/use-trackings";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { emitTourResult } from "@/features/tour/store";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";

const schema = z.object({
  name: z.string().min(2, "Nome obrigatório"),
  phone: z.string().min(14, "Telefone inválido"),
  email: z.email("E-mail inválido").optional().or(z.literal("")),
  description: z.string().optional(),
  statusId: z.string().min(1, "Selecione um status"),
  tags: z.array(z.string()).optional(),
  position: z.enum(["first", "last"], {
    error: "Selecione uma posição",
  }),
  orgProjectId: z.string().optional(),
});

type FormData = z.infer<typeof schema>;

interface AddLeadSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sem tracking (ex.: /contatos), o formulário pergunta em qual ele entra. */
  trackingId?: string;
  /** Mostra o campo "Tracking" já preenchido com este valor, mas trocável (ex.: Chat). */
  defaultTrackingId?: string;
}

export default function AddLeadSheet({
  open,
  onOpenChange,
  trackingId,
  defaultTrackingId,
}: AddLeadSheetProps) {
  const queryClient = useQueryClient();
  const { earn } = useSpacePointCtx();
  const [chosenTrackingId, setChosenTrackingId] = useState(defaultTrackingId ?? "");
  const selectedTrackingId = trackingId ?? chosenTrackingId;
  const shouldAskTracking = !trackingId;
  const { trackings, isLoading: isLoadingTrackings } = useQueryTrackings();
  const { status, isLoadingStatus } = useStatus(selectedTrackingId);
  const { projects, isLoading: isLoadingProjects } = useOrgProjects();
  const [selectedCountry, setSelectedCountry] = useState(countries[0]);
  const [validateNumber, setValidateNumber] = useState(true);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      phone: "",
      email: "",
      description: "",
      statusId: "",
      tags: [],
      position: "first",
      orgProjectId: "",
    },
  });

  useEffect(() => {
    if (status?.[0]?.id) {
      setValue("statusId", status[0].id);
    }
  }, [status]);

  const onCreateLead = useMutation(
    orpc.leads.createWithTags.mutationOptions({
      onSuccess: (data) => {
        queryClient.invalidateQueries({
          queryKey: [
            "leads.listLeadsByStatus",
            data.lead.statusId,
            data.lead.trackingId,
          ],
        });

        if (shouldAskTracking) {
          queryClient.invalidateQueries({ queryKey: orpc.leads.key() });
        }
        // Com o número validado o lead já nasce com conversa: o Chat precisa listá-la.
        if (validateNumber) {
          queryClient.invalidateQueries({ queryKey: ["conversations.list"] });
        }
        toast.success("Lead criado com sucesso");
        earn("create_lead", "Lead criado 🎯");
        emitTourResult({ kind: GUIDE_RESULT_KINDS.leadCreated, href: `/contatos/${data.lead.id}` });
        reset();
        onOpenChange(false);
      },
      onError: (error) => {
        toast.error(error.message);
      },
    }),
  );

  const { tags, isLoadingTags } = useTags({ trackingId: selectedTrackingId });
  const createTag = useCreateTag();
  const canCreateTags = useCanCreateTags();
  const [newTag, setNewTag] = useState("");

  const selectedStatus = watch("statusId");
  const selectedTags = watch("tags") || [];

  const toggleTag = (id: string) => {
    const updated = selectedTags.includes(id)
      ? selectedTags.filter((t) => t !== id)
      : [...selectedTags, id];

    setValue("tags", updated);
    setNewTag("");
  };

  const removeTag = (id: string) => {
    setValue(
      "tags",
      selectedTags.filter((t) => t !== id),
    );
  };

  const handleCreateTag = () => {
    if (newTag.trim() === "") return;
    createTag.mutate({
      name: newTag,
      trackingId: selectedTrackingId,
    });
    setNewTag("");
  };

  const selectedTagsData = tags?.filter((t) => selectedTags.includes(t.id));

  const onSubmit = (data: FormData) => {
    if (!selectedTrackingId) {
      toast.error("Escolha o tracking do lead");
      return;
    }
    const phone = normalizePhone(selectedCountry.ddi + data.phone);
    onCreateLead.mutate({
      name: data.name.trim(),
      phone,
      email: data.email,
      description: data.description,
      statusId: data.statusId,
      trackingId: selectedTrackingId,
      position: data.position,
      tagIds: selectedTags,
      validateNumber,
      orgProjectId: data.orgProjectId || undefined,
    });
  };

  const isCreatingLead = onCreateLead.isPending;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Novo Lead</SheetTitle>
          <SheetDescription>Crie um novo lead para o tracking</SheetDescription>
        </SheetHeader>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4 h-full overflow-y-auto px-4 pb-4"
        >
          {shouldAskTracking && (
            <div className="flex flex-col gap-y-2">
              <Label>
                Tracking <span className="text-destructive">*</span>
              </Label>
              <Select value={chosenTrackingId} onValueChange={setChosenTrackingId}>
                <SelectTrigger className="w-full" data-guide={GUIDE_ANCHORS.leadSheetTracking.id}>
                  <SelectValue
                    placeholder={isLoadingTrackings ? "Carregando…" : "Em qual funil o lead entra?"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {trackings.map((tracking) => (
                    <SelectItem key={tracking.id} value={tracking.id}>
                      {tracking.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Nome */}
          <div className="flex flex-col gap-y-2">
            <Label htmlFor="name">
              Nome <span className="text-destructive">*</span>
            </Label>

            <InputGroup data-guide={GUIDE_ANCHORS.leadSheetName.id}>
              <InputGroupInput
                id="name"
                placeholder="Nome"
                disabled={isCreatingLead}
                {...register("name")}
              />
              <InputGroupAddon>
                <UserRoundPlus />
              </InputGroupAddon>
            </InputGroup>

            {errors.name && <FieldError>{errors.name.message}</FieldError>}
          </div>

          {/* Telefone */}
          <div
            className="flex flex-col gap-y-2"
            data-guide={GUIDE_ANCHORS.leadSheetPhone.id}
          >
            <div className="flex items-center justify-between">
              <Label htmlFor="phone">
                Telefone <span className="text-destructive">*</span>
              </Label>
              <div className="flex items-center gap-x-2">
                <Label htmlFor="validateNumber" className="text-xs font-medium">
                  Validar número
                </Label>
                <Switch
                  id="validateNumber"
                  checked={validateNumber}
                  onCheckedChange={setValidateNumber}
                  className="ml-auto"
                />
              </div>
            </div>

            <InputGroup>
              <InputGroupAddon align="inline-start">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <InputGroupButton variant="ghost" className="text-xs">
                      <img
                        src={selectedCountry.flag}
                        alt={selectedCountry.country}
                        className="w-5 h-4 rounded-sm"
                      />
                      <span>{selectedCountry.ddi}</span>
                      <ChevronDownIcon className="size-3" />
                    </InputGroupButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="[--radius:0.95rem] max-h-30 overflow-y-auto"
                  >
                    <DropdownMenuGroup>
                      {countries.map((country) => (
                        <DropdownMenuItem
                          key={country.code}
                          onClick={() => setSelectedCountry(country)}
                        >
                          <img
                            src={country.flag}
                            alt={country.country}
                            className="w-5 h-4 rounded-sm"
                          />
                          <span>{country.ddi}</span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </InputGroupAddon>
              <InputGroupInput
                id="phone"
                {...register("phone")}
                onChange={(e) => {
                  setValue("phone", phoneMask(e.target.value));
                }}
                placeholder="(00) 0000-0000"
                className="pl-0"
              />
            </InputGroup>

            {errors.phone && <FieldError>{errors.phone.message}</FieldError>}
          </div>

          {/* Email */}
          <div className="flex flex-col gap-y-2">
            <Label htmlFor="email">E-mail</Label>

            <InputGroup>
              <InputGroupInput
                id="email"
                placeholder="E-mail"
                disabled={isCreatingLead}
                {...register("email")}
              />
              <InputGroupAddon>
                <Mail />
              </InputGroupAddon>
            </InputGroup>

            {errors.email && <FieldError>{errors.email.message}</FieldError>}
          </div>

          {/* Descrição */}
          <div className="flex flex-col gap-y-2">
            <Label htmlFor="description">Descrição</Label>
            <InputGroup>
              <InputGroupTextarea
                id="description"
                placeholder="Descrição"
                disabled={isCreatingLead}
                {...register("description")}
              />
            </InputGroup>
          </div>

          {/* Status */}
          <div className="flex flex-col gap-y-2">
            <Label>
              Status <span className="text-destructive">*</span>
            </Label>

            {isLoadingStatus ? (
              <Skeleton className="h-10" />
            ) : (
              <Controller
                name="statusId"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value}
                    disabled={isCreatingLead}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={"Selecione um status"} />
                    </SelectTrigger>
                    <SelectContent>
                      {status?.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            )}

            {errors.statusId && (
              <FieldError>{errors.statusId.message}</FieldError>
            )}
          </div>

          {/* Projetos/Clientes */}
          <div className="flex flex-col gap-y-2">
            <Label>Projetos/Clientes</Label>

            {isLoadingProjects ? (
              <Skeleton className="h-10" />
            ) : (
              <Controller
                name="orgProjectId"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                    disabled={isCreatingLead}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Selecione um projeto/cliente (opcional)" />
                    </SelectTrigger>
                    <SelectContent>
                      {projects?.map((project) => (
                        <SelectItem key={project.id} value={project.id}>
                          {project.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </div>

          <div className="flex flex-col gap-y-2">
            <Label htmlFor="position">Posição</Label>

            <Controller
              name="position"
              control={control}
              render={({ field }) => (
                <Select
                  onValueChange={field.onChange}
                  defaultValue={field.value}
                  disabled={!selectedStatus || isCreatingLead}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione uma posição" />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="first" className="cursor-pointer">
                      Início da coluna
                    </SelectItem>
                    <SelectItem value="last" className="cursor-pointer">
                      Fim da coluna
                    </SelectItem>
                  </SelectContent>
                </Select>
              )}
            />

            {errors.position && (
              <FieldError>{errors.position.message}</FieldError>
            )}
          </div>

          <div className="flex flex-col gap-y-2">
            <Label>Tags</Label>

            {isLoadingTags ? (
              <Skeleton className="h-10" />
            ) : (
              <Tags>
                <TagsTrigger
                  disabled={isCreatingLead}
                  placeholder="Selecione uma tag"
                >
                  {selectedTagsData?.map((tag) => (
                    <TagsValue key={tag.id} onRemove={() => removeTag(tag.id)}>
                      {tag.name}
                    </TagsValue>
                  ))}
                </TagsTrigger>

                <TagsContent>
                  <TagsInput
                    value={newTag}
                    onValueChange={setNewTag}
                    placeholder="Pesquisar tags..."
                  />

                  <TagsList>
                    <TagsEmpty>
                      {canCreateTags ? (
                        <button
                          type="button"
                          className="mx-auto flex items-center gap-2"
                          onClick={handleCreateTag}
                        >
                          <PlusIcon size={14} />
                          Criar tag: {newTag}
                        </button>
                      ) : (
                        "Nenhuma tag encontrada."
                      )}
                    </TagsEmpty>

                    <TagsGroup>
                      {tags?.map((tag) => (
                        <TagsItem
                          key={tag.id}
                          value={tag.name}
                          onSelect={() => toggleTag(tag.id)}
                        >
                          <span>{tag.name}</span>

                          {selectedTags.includes(tag.id) && (
                            <CheckIcon className="h-4 w-4 ml-auto" />
                          )}
                        </TagsItem>
                      ))}
                    </TagsGroup>
                  </TagsList>
                </TagsContent>
              </Tags>
            )}
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={isCreatingLead}
            data-guide={GUIDE_ANCHORS.leadSheetSubmit.id}
          >
            {isCreatingLead ? <Spinner /> : "Criar lead"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
