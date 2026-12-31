import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { SkinChrome } from "@/components/ui/tactical/SkinChrome"

const badgeVariants = cva(
  "group/badge relative isolate inline-flex w-fit max-w-full shrink-0 items-center justify-center gap-1 overflow-hidden rounded-none !border-0 !bg-transparent font-mono font-bold uppercase leading-none tracking-[0.05em] whitespace-nowrap select-none transition-[color,filter] duration-75 ease-linear outline-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)] [&>span>svg]:pointer-events-none [&>span>svg]:size-3 [&>span>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "text-[#f4f5f0] [text-shadow:0_1px_1px_rgba(0,0,0,0.9)]",
        muted: "text-[var(--spa-text-secondary)] [text-shadow:0_1px_1px_rgba(0,0,0,0.9)]",
        cyan: "text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]",
        amber: "text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]",
        emerald: "text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]",
        magenta: "text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]",
        danger: "text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]",
        // Legacy aliases preserved for backward compatibility across existing call sites
        secondary: "text-[#f4f5f0] [text-shadow:0_1px_1px_rgba(0,0,0,0.9)]",
        destructive: "text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]",
        outline: "text-[#f4f5f0] [text-shadow:0_1px_1px_rgba(0,0,0,0.9)]",
        ghost: "px-1.5 text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]",
      },
      size: {
        // wEndcap=13px (20px height) -> px-[18px] (> 13 + 4px)
        xs: "h-5 px-[18px] text-[9px]",
        // wEndcap=16px (24px height) -> px-[21px] (> 16 + 4px)
        sm: "h-6 px-[21px] text-[10px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "xs",
    },
  }
)

type BadgeVariantName = NonNullable<VariantProps<typeof badgeVariants>["variant"]>

const BADGE_SKIN_TONE_CLASS: Record<BadgeVariantName, string> = {
  default: "spa-badge-chip-tone-default",
  muted: "spa-badge-chip-tone-muted",
  cyan: "spa-badge-chip-tone-cyan",
  amber: "spa-badge-chip-tone-amber",
  emerald: "spa-badge-chip-tone-emerald",
  magenta: "spa-badge-chip-tone-magenta",
  danger: "spa-badge-chip-tone-danger",
  secondary: "spa-badge-chip-tone-muted",
  destructive: "spa-badge-chip-tone-danger",
  outline: "spa-badge-chip-tone-default",
  ghost: "",
}

function Badge({
  className,
  variant = "default",
  size = "xs",
  render,
  children,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  const resolvedVariant: BadgeVariantName = variant ?? "default"
  const resolvedSize = size ?? "xs"
  const isGhost = resolvedVariant === "ghost"
  const skinSizeClass = resolvedSize === "sm" ? "spa-badge-chip-sm" : "spa-badge-chip-xs"

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant: resolvedVariant, size: resolvedSize }), className),
        children: (
          <>
            {!isGhost && (
              <SkinChrome
                slot="badge-chip"
                underlay
                className={cn(skinSizeClass, BADGE_SKIN_TONE_CLASS[resolvedVariant])}
              />
            )}
            <span className="relative z-10 inline-flex min-w-0 items-center justify-center gap-1 leading-none">
              {children}
            </span>
          </>
        ),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant: resolvedVariant,
      size: resolvedSize,
    },
  })
}

export { Badge, badgeVariants }
