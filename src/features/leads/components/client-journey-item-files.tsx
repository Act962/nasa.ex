"use client";

import { useState } from "react";
import { PaperclipIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Uploader } from "@/components/file-uploader/uploader";
import { useConstructUrl } from "@/hooks/use-construct-url";
import { useAttachClientJourneyFile } from "../hooks/use-lead-client-panel";

// Arquivos de um item do acompanhamento (spec 0193, RF-8): vão para os arquivos do lead, ligados ao item.

interface ItemFile {
  id: string;
  name: string;
  fileUrl: string;
}

function FileLink({ file }: { file: ItemFile }) {
  const url = useConstructUrl(file.fileUrl);
  return (
    <a href={url} target="_blank" rel="noreferrer" className="max-w-40 truncate rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground">
      {file.name}
    </a>
  );
}

export function ClientJourneyItemFileList({ files }: { files: ItemFile[] }) {
  if (files.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 pl-7 pt-0.5">
      {files.map((file) => (
        <FileLink key={file.id} file={file} />
      ))}
    </div>
  );
}

export function ClientJourneyItemAttachButton({ leadId, subActionId }: { leadId: string; subActionId: string }) {
  const attachFile = useAttachClientJourneyFile();
  const [isOpen, setIsOpen] = useState(false);

  const attach = (fileUrl: string, fileName?: string) => {
    if (!fileUrl) return;
    attachFile.mutate(
      { leadId, subActionId, fileUrl, name: fileName ?? "Arquivo", mimeType: fileUrl.split(".").pop() ?? "application/octet-stream" },
      { onSuccess: () => setIsOpen(false), onError: (error) => toast.error(error.message) },
    );
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7 shrink-0 text-muted-foreground" aria-label="Anexar arquivo ao item">
          <PaperclipIcon className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <Uploader fileTypeAccepted="outros" onConfirm={attach} />
      </PopoverContent>
    </Popover>
  );
}
