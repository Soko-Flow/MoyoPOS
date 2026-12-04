import { cn } from "cn"

function AspectRatio({
  ratio,
  className,
  style,
  ...props
}: React.ComponentProps<"div"> & { ratio: number }) {
  return (
    <div
      data-slot="aspect-ratio"
      className={cn("relative aspect-(--ratio)", className)}
      {...props}
      style={
        {
          ...style,
          "--ratio": ratio,
        } as React.CSSProperties
      }
    />
  )
}

export { AspectRatio }
