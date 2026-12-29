"use client";

import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { CopyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

// Link do aparelho, mostrado uma vez só: a chave não fica guardada (spec 0208, RS-1).
export function DeviceLinkDialog({ link, onClose }: { link: string | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(link)} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Abra este link no aparelho</DialogTitle>
        </DialogHeader>
        {link ? (
          <div className="space-y-4">
            <div className="flex justify-center rounded-xl bg-white p-4">
              <QRCodeSVG value={link} size={220} />
            </div>
            <div className="flex gap-2">
              <Input readOnly value={link} className="text-xs" />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copiar link"
                onClick={() => {
                  void navigator.clipboard.writeText(link);
                  toast.success("Link copiado");
                }}
              >
                <CopyIcon className="size-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Este link só aparece agora. Ele é a chave do aparelho: não compartilhe fora dele. No APK, cole este link na primeira abertura.</p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
