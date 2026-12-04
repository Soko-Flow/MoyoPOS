"use client";

import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";
import { Logo } from "../global/logo";

function layer(depth: number): CSSProperties {
  return {
    transform: `translate3d(calc(var(--mx, 0) * ${depth}px), calc(var(--my, 0) * ${depth}px), 0)`,
  };
}

export function AuthShowcase({ className }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const s = {
      tx: 0,
      ty: 0,
      x: 0,
      y: 0,
      px: 0,
      py: 0,
      cx: 0,
      cy: 0,
      inside: false,
      presence: 0,
    };
    let frame = 0;

    const tick = () => {
      s.x += (s.tx - s.x) * 0.08;
      s.y += (s.ty - s.y) * 0.08;
      s.cx += (s.px - s.cx) * 0.2;
      s.cy += (s.py - s.cy) * 0.2;
      s.presence += ((s.inside ? 1 : 0) - s.presence) * 0.08;

      root.style.setProperty("--mx", s.x.toFixed(4));
      root.style.setProperty("--my", s.y.toFixed(4));
      root.style.setProperty("--px", `${s.cx.toFixed(1)}px`);
      root.style.setProperty("--py", `${s.cy.toFixed(1)}px`);
      root.style.setProperty("--glow", s.presence.toFixed(3));

      frame = requestAnimationFrame(tick);
    };

    const onMove = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect();
      s.px = event.clientX - rect.left;
      s.py = event.clientY - rect.top;
      if (!s.inside && s.presence < 0.01) {
        s.cx = s.px;
        s.cy = s.py;
      }
      s.tx = (s.px / rect.width) * 2 - 1;
      s.ty = (s.py / rect.height) * 2 - 1;
      s.inside = true;
    };

    const onLeave = () => {
      s.tx = 0;
      s.ty = 0;
      s.inside = false;
    };

    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", onLeave);
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative flex-col justify-between overflow-hidden p-10 text-foreground",
        className,
      )}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0" />

      <div className="mb-16">
        <div className="relative flex items-center text-2xl gap-2 font-semibold">
          <Logo size={48} />
        </div>

        <div className="relative max-w-md mt-4">
          <p className="text-2xl font-semibold tracking-tight">
            {site.tagline}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Sales, stock, payments and your team in one app, even when the
            internet is down.
          </p>
        </div>
      </div>

      <Scene />
    </div>
  );
}

function Scene() {
  return (
    <div
      aria-hidden
      className="relative flex flex-1 items-center justify-center perspective-distant"
    >
      <div
        className="relative aspect-[1/0.9] w-[min(30rem,90%)] transform-3d"
        style={{
          transform:
            "rotateX(calc(var(--my, 0) * -7deg)) rotateY(calc(var(--mx, 0) * 9deg))",
        }}
      >
        <div
          className="absolute top-[14%] left-[22%] w-[56%]"
          style={layer(18)}
        >
          <Card>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Table 4</span>
              <span>Order #1042</span>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs">
              <Line name="Coffee × 2" price="$4.00" />
              <Line name="Grilled chicken" price="$9.50" />
              <Line name="Fresh juice" price="$5.00" />
            </ul>
            <div className="mt-3 flex items-center justify-between border-t pt-3 text-sm font-semibold">
              <span>Total</span>
              <span>$18.50</span>
            </div>
            <div className="mt-3 inline-flex items-center gap-1.5 bg-foreground px-2 py-1 text-[11px] font-medium text-background">
              <span className="size-1.5 rounded-full bg-background" />
              Paid · Mobile money
            </div>
          </Card>
        </div>

        <div className="absolute top-0 left-0 w-[40%]" style={layer(36)}>
          <Card>
            <p className="text-[11px] text-muted-foreground">
              Today&apos;s sales
            </p>
            <p className="mt-1 text-lg font-semibold">
              $1,284{" "}
              <span className="text-xs font-medium text-muted-foreground">
                +18%
              </span>
            </p>
            <svg viewBox="0 0 120 36" className="mt-2 h-9 w-full" fill="none">
              <polyline
                points="0,30 15,26 30,28 45,18 60,21 75,12 90,15 105,6 120,8"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
          </Card>
        </div>

        <div
          className="absolute top-[4%] right-0 flex w-[30%] flex-col gap-2"
          style={layer(52)}
        >
          {["Cash", "Mobile money", "Bank"].map((method) => (
            <Card key={method} className="px-3 py-2 text-xs font-medium">
              {method}
            </Card>
          ))}
        </div>

        <div
          className="absolute right-[2%] bottom-[4%] w-[42%]"
          style={layer(30)}
        >
          <Card>
            <p className="text-[11px] text-muted-foreground">Low stock</p>
            <p className="mt-1 text-sm font-medium">Fresh milk · 4 left</p>
            <div className="mt-2 h-1.5 w-full bg-muted">
              <div className="h-full w-[18%] bg-foreground" />
            </div>
          </Card>
        </div>

        <div className="absolute bottom-0 left-[4%] w-[40%]" style={layer(44)}>
          <Card className="flex items-center gap-2 text-xs">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-foreground opacity-40" />
              <span className="relative inline-flex size-2 rounded-full bg-foreground" />
            </span>
            Back online · 3 sales synced
          </Card>
        </div>
      </div>
    </div>
  );
}

function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "border bg-background p-4 shadow-foreground/5 transition-transform duration-300 hover:-translate-y-1",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Line({ name, price }: { name: string; price: string }) {
  return (
    <li className="flex items-center justify-between">
      <span>{name}</span>
      <span className="text-muted-foreground">{price}</span>
    </li>
  );
}
