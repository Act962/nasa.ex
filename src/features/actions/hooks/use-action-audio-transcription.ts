import { useMutation } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

export const useTranscribeActionAudio = () => useMutation(orpc.action.transcribeAudio.mutationOptions());
