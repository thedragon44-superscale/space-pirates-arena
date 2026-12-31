import * as React from "react"
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { SkinChrome, type SkinChromeTone } from "@/components/ui/tactical/SkinChrome"

const toggleVariants = cva(
  "relative isolate inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-none border-0 bg-transparent font-sans font-semibold uppercase tracking-[0.04em] leading-none whitespace-nowrap transition-[color,filter,opacity] duration-75 ease-linear outline-none select-none hover:text-foreground focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)] disabled:pointer-events-none disabled:opacity-50 aria-pressed:text-[var(--spa-ink-dark)] aria-pressed:font-bold aria-pressed:[text-shadow:none] data-pressed:text-[var(--spa-ink-dark)] data-pressed:font-bold data-pressed:[text-shadow:none] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        default: "text-muted-foreground",
        outline: "text-muted-foreground hover:text-foreground",
      },
      size: {
        default: "h-8 min-w-8 px-3 text-[11px]",
        sm: "h-7 min-w-7 px-3 text-[10px]",
        xs: "h-6 min-w-6 px-2.5 text-[10px]",
        lg: "h-9 min-w-9 px-3.5 text-xs",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants> & {
    spacing?: number
  }
>({
  size: "default",
  variant: "default",
  spacing: 0,
})

function ToggleGroup({
  className,
  variant = "default",
  size = "default",
  spacing = 0,
  children,
  ...props
}: ToggleGroupPrimitive.Props &
  VariantProps<typeof toggleVariants> & {
    spacing?: number
  }) {
  return (
    <ToggleGroupPrimitive
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      style={{ "--gap": spacing } as React.CSSProperties}
      className={cn(
        "group/toggle-group relative flex w-fit flex-row items-center gap-[--spacing(var(--gap))] rounded-none border-0 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
        spacing === 0 && "spa-segment-tray-shell p-[5px] gap-0.5",
        className
      )}
      {...props}
    >
      {spacing === 0 && <SkinChrome slot="segment-tray" className="z-20" />}
      <ToggleGroupContext.Provider value={{ variant, size, spacing }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive>
  )
}

function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  tone = "cyan",
  ...props
}: TogglePrimitive.Props &
  VariantProps<typeof toggleVariants> & {
    tone?: SkinChromeTone
  }) {
  const context = React.useContext(ToggleGroupContext)

  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      data-variant={variant ?? context.variant}
      data-size={size ?? context.size}
      data-spacing={context.spacing}
      className={cn(
        toggleVariants({
          variant: variant ?? context.variant,
          size: size ?? context.size,
        }),
        "z-10 min-w-0 shrink-0 focus-visible:z-20",
        className
      )}
      {...props}
    >
      <SkinChrome slot="segment-active" tone={tone} size="xs" underlay />
      <span className="relative z-10 inline-flex min-w-0 max-w-full items-center justify-center gap-1.5 truncate leading-none">
        {children}
      </span>
    </TogglePrimitive>
  )
}

export { ToggleGroup, ToggleGroupItem, toggleVariants }
