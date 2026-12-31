import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"
import { SkinChrome } from "@/components/ui/tactical/SkinChrome"

function Switch({
  className,
  size = "default",
  ...props
}: SwitchPrimitive.Root.Props & {
  size?: "sm" | "default"
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch relative inline-flex shrink-0 cursor-pointer items-center rounded-none border-0 bg-[var(--spa-surface-well)] transition-colors duration-75 ease-linear outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/75 disabled:cursor-not-allowed disabled:opacity-50 data-checked:bg-cyan-500/20 data-[size=default]:h-5 data-[size=default]:w-9 data-[size=sm]:h-4 data-[size=sm]:w-7",
        className
      )}
      {...props}
    >
      <SkinChrome slot="switch-track" className="z-10" />
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "relative z-20 pointer-events-none block rounded-none bg-transparent transition-transform duration-75 ease-linear group-data-[size=default]/switch:size-3.5 group-data-[size=sm]/switch:size-2.5 data-unchecked:translate-x-[3px] group-data-[size=default]/switch:data-checked:translate-x-[19px] group-data-[size=sm]/switch:data-checked:translate-x-[15px]"
        )}
      >
        <SkinChrome slot="switch-thumb" />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  )
}

export { Switch }
