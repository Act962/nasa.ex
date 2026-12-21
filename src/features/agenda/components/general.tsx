import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import z from "zod";
import { useUpdateAgenda } from "../hooks/use-agenda";
import { slugify } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";

const url = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
const DURATION_PRESETS_MINUTES = [15, 30, 45, 60, 90];
const LONG_DURATION_MINUTES = 240;

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

const formSchema = z.object({
  name: z.string(),
  description: z.string().optional().nullable(),
  slug: z.string().optional(),
  slotDuration: z.number().optional(),
  specialty: z.string().max(60).optional().nullable(),
  unit: z.string().max(60).optional().nullable(),
  professionalNotes: z.string().max(900).optional().nullable(),
});

type FormData = z.infer<typeof formSchema>;

interface Agenda {
  id: string;
  name: string;
  description: string | null;
  slug: string;
  slotDuration: number;
  specialty?: string | null;
  unit?: string | null;
  professionalNotes?: string | null;
}

interface GeneralProps {
  defaultValues: Agenda;
}

export function General({ defaultValues }: GeneralProps) {
  const updateAgenda = useUpdateAgenda();

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: defaultValues || {
      name: "",
      description: null,
      slug: "",
      slotDuration: 30,
      isActive: true,
    },
  });

  const onSubmit = async (data: FormData) => {
    updateAgenda.mutate({
      agendaId: defaultValues.id,
      name: data.name,
      description: data.description,
      slug: data.slug,
      slotDuration: data.slotDuration,
      specialty: data.specialty ?? null,
      unit: data.unit ?? null,
      professionalNotes: data.professionalNotes ?? null,
    }, { onSuccess: () => form.reset(data) });
  };

  const isSubmitting = updateAgenda.isPending;
  const slotDuration = useWatch({ control: form.control, name: "slotDuration" });
  const isDirty = form.formState.isDirty;

  return (
    <form className="space-y-5" onSubmit={form.handleSubmit(onSubmit)}>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card className="bg-transparent">
          <CardHeader>
            <CardTitle className="text-base">Página de agendamento</CardTitle>
            <CardDescription>O que o cliente vê ao abrir o link.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field>
              <FieldLabel>Título</FieldLabel>
              <Input placeholder="Título da agenda" disabled={isSubmitting} {...form.register("name")} />
              <FieldError>{form.formState.errors.name?.message}</FieldError>
            </Field>

            <Field>
              <FieldLabel>Descrição</FieldLabel>
              <Textarea placeholder="Descrição da agenda" rows={4} disabled={isSubmitting} {...form.register("description")} />
              <FieldError>{form.formState.errors.description?.message}</FieldError>
            </Field>

            <Field>
              <FieldLabel>Link público</FieldLabel>
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <InputGroupText>{url}/agenda/.../</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  className="pl-0!"
                  disabled={isSubmitting}
                  {...form.register("slug", {
                    onChange: (event) => {
                      form.setValue("slug", slugify(event.target.value), { shouldDirty: true });
                    },
                  })}
                />
              </InputGroup>
              <FieldError>{form.formState.errors.slug?.message}</FieldError>
            </Field>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card className="bg-transparent">
            <CardHeader>
              <CardTitle className="text-base">Duração</CardTitle>
              <CardDescription>Quanto tempo cada agendamento ocupa na agenda.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {DURATION_PRESETS_MINUTES.map((minutes) => (
                  <Button
                    key={minutes}
                    type="button"
                    size="sm"
                    variant={slotDuration === minutes ? "default" : "outline"}
                    className="rounded-full"
                    disabled={isSubmitting}
                    onClick={() => form.setValue("slotDuration", minutes, { shouldDirty: true })}
                  >
                    {formatDuration(minutes)}
                  </Button>
                ))}
              </div>
              <Field>
                <InputGroup className="max-w-56">
                  <InputGroupInput
                    placeholder="30"
                    min={1}
                    type="number"
                    aria-label="Duração em minutos"
                    disabled={isSubmitting}
                    {...form.register("slotDuration", { valueAsNumber: true })}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupText>minutos</InputGroupText>
                  </InputGroupAddon>
                </InputGroup>
                <FieldError>{form.formState.errors.slotDuration?.message}</FieldError>
              </Field>
              {slotDuration && slotDuration > LONG_DURATION_MINUTES && (
                <p className="text-xs text-warning">
                  Cada agendamento ocupa {formatDuration(slotDuration)}. Confira se a duração está certa.
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="bg-transparent" data-guide={GUIDE_ANCHORS.agendaLevelsFields.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                WhatsApp em níveis
                <span className="rounded-full border px-2 py-0.5 text-[11px] font-normal text-muted-foreground">opcional</span>
              </CardTitle>
              <CardDescription>
                Com especialidade ou unidade preenchidas, o cliente escolhe primeiro a especialidade, depois a unidade e depois esta
                agenda. Em branco, a agenda aparece na lista única de sempre.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel>Especialidade</FieldLabel>
                  <Input placeholder="Ex.: Oftalmologia Geral" maxLength={60} disabled={isSubmitting} {...form.register("specialty")} />
                </Field>
                <Field>
                  <FieldLabel>Unidade</FieldLabel>
                  <Input placeholder="Ex.: Unidade Centro" maxLength={60} disabled={isSubmitting} {...form.register("unit")} />
                </Field>
              </div>
              <Field>
                <FieldLabel>Ficha do profissional</FieldLabel>
                <Textarea
                  rows={4}
                  maxLength={900}
                  placeholder="Enviada ao cliente antes dos dias. Ex.: atende a partir de 8 anos; todos os convênios, exceto Intermed; consulta particular: R$ 400,00."
                  disabled={isSubmitting}
                  {...form.register("professionalNotes")}
                />
              </Field>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="sticky bottom-0 z-[5] flex items-center gap-3 border-t bg-background/95 py-3 backdrop-blur">
        <span className="text-xs text-muted-foreground">{isDirty ? "Alterações não salvas" : "Sem alterações"}</span>
        <div className="flex-1" />
        {isDirty && (
          <Button type="button" variant="ghost" disabled={isSubmitting} onClick={() => form.reset()}>
            Descartar
          </Button>
        )}
        <Button type="submit" disabled={isSubmitting || !isDirty}>
          {isSubmitting && <Spinner />}
          Salvar
        </Button>
      </div>
    </form>
  );
}
