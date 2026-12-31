import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"

import { cn } from "@/lib/utils"
import { SkinChrome } from "@/components/ui/tactical/SkinChrome"

function ScrollArea({
  className,
  children,
  ...props
}: ScrollAreaPrimitive.Root.Props) {
  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      className={cn("relative flex flex-col min-h-0 overflow-hidden", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-area-viewport"
        className="w-full flex-auto min-h-0 max-h-[inherit] rounded-none outline-none focus-visible:ring-1 focus-visible:ring-ring/50"
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollBar({
  className,
  orientation = "vertical",
  ...props
}: ScrollAreaPrimitive.Scrollbar.Props) {
  const isVertical = orientation === "vertical"
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        "relative flex touch-none p-[2px] transition-opacity duration-75 ease-linear select-none data-[orientation=horizontal]:h-2 data-[orientation=horizontal]:flex-col data-[orientation=horizontal]:border-t data-[orientation=horizontal]:border-t-transparent data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2.5 data-[orientation=vertical]:bg-[var(--spa-surface-well)]",
        className
      )}
      {...props}
    >
      {isVertical && <SkinChrome slot="scroll-track" className="z-0" />}
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className={cn(
          "relative z-10 flex-1 rounded-none transition-colors duration-75 ease-linear",
          isVertical
            ? "bg-transparent hover:brightness-125"
            : "bg-[rgba(148,176,216,0.36)] hover:bg-[var(--spa-cyan)]/75"
        )}
      >
        {isVertical && <SkinChrome slot="scroll-thumb" tone="cyan" />}
      </ScrollAreaPrimitive.Thumb>
    </ScrollAreaPrimitive.Scrollbar>
  )
}

export { ScrollArea, ScrollBar }
