"use client"

import * as React from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"

function Popover({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

const CONTENT_ANIMATION =
  "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-(--radix-popover-content-transform-origin)"

// A camada (z-*) precisa ficar no elemento que o Radix posiciona; o resto do visual vai na caixa.
function splitLayerClasses(className: string | undefined) {
  const tokens = (className ?? "").split(/\s+/).filter(Boolean)
  const isLayer = (token: string) => /^!?z-/.test(token)
  return {
    layer: tokens.filter(isLayer).join(" "),
    surface: tokens.filter((token) => !isLayer(token)).join(" "),
  }
}

// Todo popover tem um X para fechar (muita gente não sabe que pode tocar fora).
// No celular ele abre no meio da tela, com 95% da largura (regra em globals.css).
function PopoverContent({
  className,
  align = "center",
  sideOffset = 4,
  style,
  children,
  hideCloseButton = false,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content> & { hideCloseButton?: boolean }) {
  const { layer, surface } = splitLayerClasses(className)
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        className={cn("relative z-50 outline-hidden max-sm:w-[95vw]", CONTENT_ANIMATION, layer)}
        {...props}
      >
        <div
          data-slot="popover-surface"
          style={style}
          className={cn(
            "bg-popover text-popover-foreground w-72 rounded-[24px] border border-line p-4 shadow-lg max-w-[calc(100vw-1rem)]",
            surface,
            "max-sm:!w-full max-sm:!max-w-none max-sm:max-h-[85dvh] max-sm:overflow-y-auto"
          )}
        >
          {children}
        </div>
        {!hideCloseButton && (
          <PopoverPrimitive.Close
            aria-label="Fechar"
            className="absolute -right-2 -top-2 z-10 flex size-8 items-center justify-center rounded-full border border-line bg-popover text-muted-foreground shadow-md transition hover:text-foreground active:bg-accent"
          >
            <XIcon className="size-4" />
          </PopoverPrimitive.Close>
        )}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}

function PopoverAnchor({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />
}

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor }
