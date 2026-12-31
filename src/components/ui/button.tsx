import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-none border-0 bg-clip-padding text-xs font-medium leading-none tracking-[0.04em] whitespace-nowrap transition-all duration-75 ease-linear outline-none select-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)] active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:drop-shadow-[0_0_5px_var(--spa-danger)] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "spa-ui-btn spa-ui-btn-primary text-[var(--spa-ink-dark)] font-bold [text-shadow:none]",
        outline:
          "spa-ui-btn spa-ui-btn-secondary text-[#f4f5f0] font-semibold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-cyan-100 aria-expanded:text-cyan-100",
        secondary:
          "spa-ui-btn spa-ui-btn-secondary text-[#f4f5f0] font-semibold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white aria-expanded:text-white",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "spa-ui-btn spa-ui-btn-danger text-[#ffd4e4] font-semibold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-3.5 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "spa-ui-btn-xs h-6 gap-1 rounded-none px-3 text-[10px] has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-none px-3 text-[11px] has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "spa-ui-btn-lg h-9 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5",
        icon: "size-8",
        "icon-xs": "size-6 rounded-none [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7 rounded-none",
        "icon-lg": "size-9",
      },
    },
    compoundVariants: [
      {
        variant: ["default", "outline", "secondary", "destructive"],
        size: ["icon", "icon-xs", "icon-sm", "icon-lg"],
        class: "spa-ui-btn-icon",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
