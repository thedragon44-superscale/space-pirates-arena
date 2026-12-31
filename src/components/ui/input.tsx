import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"
import { SkinChrome } from "@/components/ui/tactical/SkinChrome"

export interface InputProps extends React.ComponentProps<"input"> {
  /** Renders an unframed native input (for use inside compound `.spa-input-chrome-sm` wrappers). */
  bare?: boolean
  /** Optional classes applied directly to the outer `input_field` frame wrapper. */
  wrapperClassName?: string
  /** Selects `input_field` rail thickness: `md` (`6px 16px`) or `sm` (`3px 6px`). */
  chromeSize?: "sm" | "md"
}

const WRAPPER_LAYOUT_RE =
  /^(?:(?:sm|md|lg|xl|2xl):)?(?:w-|min-w-|max-w-|h-|min-h-|max-h-|size-|flex$|flex-|inline-flex$|block$|inline-block$|hidden$|shrink|grow|basis-|self-|justify-self-|col-|row-|order-|m-|mx-|my-|mt-|mr-|mb-|ml-|opacity-|disabled:opacity-)/

const WRAPPER_STATE_CLASSES = new Set([
  "spa-comms-input-e2ee",
  "spa-field-dirty",
  "spa-field-highlight",
  "spa-snap",
])

const COMPETING_INNER_RE =
  /^(?:(?:hover|focus|focus-visible|active):)?(?:bg-|border$|border-[0-9]|border-\[|border-transparent$|border-input$)|^spa-(?:input-deck|input-skin|input-skin-sm|surface-well)$|^\[border-image:none\]$/

function partitionInputClassName(className: string | undefined): {
  wrapperTokens: string[]
  inputTokens: string[]
  suggestSm: boolean
} {
  if (!className) {
    return { wrapperTokens: [], inputTokens: [], suggestSm: false }
  }

  const wrapperTokens: string[] = []
  const inputTokens: string[] = []
  let suggestSm = false

  for (const token of className.split(/\s+/)) {
    if (!token) continue
    if (
      token === "spa-input-skin-sm" ||
      token === "spa-input-deck" ||
      token === "h-5" ||
      token === "h-6" ||
      token === "h-7"
    ) {
      suggestSm = true
    }

    if (WRAPPER_STATE_CLASSES.has(token) || token.startsWith("spa-input-chrome-")) {
      wrapperTokens.push(token)
    } else if (WRAPPER_LAYOUT_RE.test(token)) {
      wrapperTokens.push(token)
    } else if (COMPETING_INNER_RE.test(token)) {
      continue
    } else {
      inputTokens.push(token)
    }
  }

  return { wrapperTokens, inputTokens, suggestSm }
}

function Input({
  className,
  wrapperClassName,
  chromeSize,
  bare = false,
  type,
  disabled,
  ...props
}: InputProps) {
  const isBare = bare || Boolean(className && className.includes("[border-image:none]"))

  if (isBare) {
    return (
      <InputPrimitive
        type={type}
        disabled={disabled}
        data-slot="input"
        className={cn(
          "h-full w-full min-w-0 rounded-none border-0 bg-transparent px-2 py-0 text-xs text-foreground shadow-none outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    )
  }

  const { wrapperTokens, inputTokens, suggestSm } = partitionInputClassName(className)
  const resolvedSize: "sm" | "md" = chromeSize ?? (suggestSm ? "sm" : "md")
  const isInvalid = props["aria-invalid"] === true || props["aria-invalid"] === "true"

  return (
    <div
      data-slot="input-wrapper"
      data-invalid={isInvalid ? "true" : undefined}
      data-disabled={disabled ? "true" : undefined}
      className={cn(
        "spa-input-shell relative isolate inline-flex h-8 w-full min-w-0 items-center overflow-hidden bg-transparent",
        resolvedSize === "sm"
          ? "spa-input-shell-sm px-[3px] py-[2px]"
          : "spa-input-shell-md px-[5px] py-[3px]",
        wrapperTokens,
        wrapperClassName
      )}
    >
      <span aria-hidden="true" className="spa-input-well" />
      <InputPrimitive
        type={type}
        disabled={disabled}
        data-slot="input"
        className={cn(
          "relative z-10 h-full w-full min-w-0 rounded-none border-0 bg-transparent px-2.5 py-0 text-xs text-foreground shadow-none outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed",
          inputTokens
        )}
        {...props}
      />
      <SkinChrome
        slot="input"
        size={resolvedSize}
        className="spa-input-chrome-overlay z-20"
      />
    </div>
  )
}

export { Input }
