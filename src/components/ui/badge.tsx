import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit max-w-full shrink-0 items-center justify-center gap-1 overflow-hidden rounded-none border-0 px-2.5 py-0.5 font-mono text-[10px] font-semibold leading-none tracking-[0.04em] uppercase whitespace-nowrap transition-[color,filter] outline-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)] [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "spa-badge-skin spa-badge-skin-primary text-cyan-100",
        secondary: "spa-badge-skin text-secondary-foreground",
        destructive: "spa-badge-skin spa-badge-skin-danger text-rose-200",
        outline: "spa-badge-skin text-foreground",
        ghost: "hover:bg-muted hover:text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
