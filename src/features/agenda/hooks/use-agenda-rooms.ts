import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

// Salas, procedimentos e sala do agendamento (spec 0192).

export const useAgendaRooms = (options: {
  includeInactive?: boolean;
  period?: { startsAt: Date; endsAt: Date; excludeAppointmentId?: string } | null;
  enabled?: boolean;
} = {}) => {
  const { data, isLoading } = useQuery({
    ...orpc.agenda.rooms.list.queryOptions({
      input: {
        includeInactive: options.includeInactive,
        startsAt: options.period?.startsAt,
        endsAt: options.period?.endsAt,
        excludeAppointmentId: options.period?.excludeAppointmentId,
      },
    }),
    enabled: options.enabled ?? true,
  });
  return { rooms: data?.rooms ?? [], isLoading };
};

export const useAgendaProcedures = (enabled = true) => {
  const { data, isLoading } = useQuery({ ...orpc.agenda.procedures.list.queryOptions({ input: {} }), enabled });
  return { procedures: data?.procedures ?? [], isLoading };
};

const invalidateAgenda = (queryClient: ReturnType<typeof useQueryClient>) =>
  queryClient.invalidateQueries({ queryKey: orpc.agenda.key() });

export const useCreateAgendaRoom = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.rooms.create.mutationOptions({
      onSuccess: () => invalidateAgenda(queryClient),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useUpdateAgendaRoom = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.rooms.update.mutationOptions({
      onSuccess: () => invalidateAgenda(queryClient),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useSetAppointmentRoom = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.appointments.setRoom.mutationOptions({
      onSuccess: () => invalidateAgenda(queryClient),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useSetAppointmentProcedures = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.appointments.setProcedures.mutationOptions({
      onSuccess: () => invalidateAgenda(queryClient),
      onError: (error) => toast.error(error.message),
    }),
  );
};

const DEFAULT_VOCABULARY = { roomLabel: "Sala", roomLabelPlural: "Salas", procedureGroupId: null, procedureLabel: null };

/** Nomes que a empresa usa para sala e procedimentos (mudam de empresa para empresa). */
export const useAgendaVocabulary = () => {
  const { data, isLoading } = useQuery(orpc.agenda.vocabulary.get.queryOptions({ input: {} }));
  return {
    vocabulary: data?.vocabulary ?? DEFAULT_VOCABULARY,
    tagGroups: data?.tagGroups ?? [],
    canManage: data?.canManage ?? false,
    isLoading,
  };
};

export const useUpdateAgendaVocabulary = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.vocabulary.update.mutationOptions({
      onSuccess: () => {
        invalidateAgenda(queryClient);
        toast.success("Configuração salva");
      },
      onError: (error) => toast.error(error.message),
    }),
  );
};
