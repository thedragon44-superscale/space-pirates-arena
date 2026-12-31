import * as React from "react"
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { SkinChrome } from "@/components/ui/tactical/SkinChrome"

const toggleVariants = cva(
  "relative isolate inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-none border border-transparent text-xs font-medium whitespace-nowrap transition-colors duration-75 ease-linear outline-none select-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-cyan-400/70 disabled:pointer-events-none disabled:opacity-50 aria-pressed:text-[var(--spa-ink-dark)] aria-pressed:font-extrabold aria-pressed:[text-shadow:none] data-pressed:text-[var(--spa-ink-dark)] data-pressed:font-extrabold data-pressed:[text-shadow:none] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        default: "bg-transparent text-muted-foreground",
        outline:
          "bg-transparent text-muted-foreground hover:text-foreground data-pressed:text-[var(--spa-ink-dark)] data-pressed:font-extrabold data-pressed:[text-shadow:none]",
      },
      size: {
        default: "h-8 min-w-8 px-2.5",
        sm: "h-7 min-w-7 px-2 text-[11px]",
        xs: "h-6 min-w-6 px-1.5 text-[10px]",
        lg: "h-9 min-w-9 px-3",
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
        "group/toggle-group relative flex w-fit flex-row items-center gap-[--spacing(var(--gap))] rounded-none data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
        spacing === 0 && "bg-[var(--spa-surface-well)] p-1",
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
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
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
        "z-10 shrink-0 focus:z-20 focus-visible:z-20 group-data-[spacing=0]/toggle-group:group-data-[orientation=horizontal]/toggle-group:-ml-px group-data-[spacing=0]/toggle-group:group-data-[orientation=horizontal]/toggle-group:first:ml-0 group-data-[spacing=0]/toggle-group:group-data-[orientation=vertical]/toggle-group:-mt-px group-data-[spacing=0]/toggle-group:group-data-[orientation=vertical]/toggle-group:first:mt-0",
        className
      )}
      {...props}
    >
      <SkinChrome slot="segment-active" tone="cyan" size="xs" underlay />
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </TogglePrimitive>
  )
}

export { ToggleGroup, ToggleGroupItem, toggleVariants }
