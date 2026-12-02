"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { describeWhatsappPhoneProblem, maskLocalPhone, normalizePhone } from "@/utils/format-phone";
import { useUpdateMemberPhone } from "../../../hooks/use-org-members";
import { parsePhone, type PhoneCountry } from "../../../utils/profile-utils";
import { ProfilePhoneInput } from "../../profile/profile-phone-input";

const BRAZIL_DDI = "+55";

interface MemberPhoneEditorProps {
  memberId: string;
  memberName: string;
  phone: string | null;
}

function toProfilePhone(country: PhoneCountry, maskedPhone: string): string {
  const digits = normalizePhone(maskedPhone);
  return digits ? `${country.ddi} ${digits}` : "";
}

/** Telefone (WhatsApp) do membro, editável por Master/Admin (spec 0157). */
export function MemberPhoneEditor({ memberId, memberName, phone }: MemberPhoneEditorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState<PhoneCountry>(() => parsePhone(phone).country);
  const [maskedPhone, setMaskedPhone] = useState("");
  const updateMemberPhone = useUpdateMemberPhone();

  const nextPhone = toProfilePhone(selectedCountry, maskedPhone);
  const formatProblem = selectedCountry.ddi === BRAZIL_DDI ? describeWhatsappPhoneProblem(nextPhone) : null;

  const openEditor = () => {
    const parsedPhone = parsePhone(phone);
    setSelectedCountry(parsedPhone.country);
    setMaskedPhone(maskLocalPhone(parsedPhone.number, parsedPhone.country));
    setIsOpen(true);
  };

  const handleSave = () => {
    updateMemberPhone.mutate(
      { memberId, phone: nextPhone },
      {
        onSuccess: () => {
          toast.success(nextPhone ? "Telefone salvo" : "Telefone removido");
          setIsOpen(false);
        },
        onError: (error) => toast.error(error.message || "Não foi possível salvar o telefone"),
      },
    );
  };

  return (
    <>
      <div className="flex items-center gap-1">
        <span className="text-sm text-muted-foreground">
          {phone ?? <em className="opacity-60">sem telefone</em>}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          onClick={openEditor}
          aria-label={`Editar telefone de ${memberName}`}
        >
          <Pencil className="size-3.5" />
        </Button>
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>WhatsApp de {memberName}</DialogTitle>
            <DialogDescription>
              É por esse número que os fluxos reconhecem a pessoa como membro da equipe e mandam os avisos. O telefone é
              do cadastro dela: vale também nas outras empresas em que ela estiver.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <ProfilePhoneInput
              selectedCountry={selectedCountry}
              phone={maskedPhone}
              isDisabled={updateMemberPhone.isPending}
              onCountryChange={setSelectedCountry}
              onPhoneChange={setMaskedPhone}
            />
            {formatProblem && <p className="text-xs text-destructive">{formatProblem}</p>}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsOpen(false)} disabled={updateMemberPhone.isPending}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={updateMemberPhone.isPending || !!formatProblem}>
              {nextPhone ? "Salvar" : "Remover telefone"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
