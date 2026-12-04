"use client";

import React, { useMemo } from "react";
import { AppLayout, PageShell } from "@/components/layout/AppLayout";
import { useAuth } from "@/lib/auth/auth-context";

function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const { user } = useAuth();

  const greeting = useMemo(() => greetingForHour(new Date().getHours()), []);
  const displayName = user?.username?.trim() || null;

  return (
    <AppLayout>
      <PageShell className="!space-y-0">
        <section
          className="relative overflow-hidden rounded-card border border-border/60 min-h-[calc(100vh-9rem)] flex items-center justify-center px-6 py-16"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 50% 0%, rgb(244 121 32 / 0.12) 0%, transparent 55%), radial-gradient(ellipse 50% 40% at 100% 100%, rgb(26 58 150 / 0.08) 0%, transparent 50%), linear-gradient(180deg, #fffdf9 0%, #f7f4ee 100%)",
          }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.35]"
            style={{
              backgroundImage:
                "radial-gradient(rgb(244 121 32 / 0.12) 1px, transparent 1px)",
              backgroundSize: "22px 22px",
              maskImage:
                "radial-gradient(ellipse 70% 60% at 50% 45%, black 20%, transparent 75%)",
            }}
          />

          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full bg-brand-400/15 blur-3xl animate-pulse"
            style={{ animationDuration: "6s" }}
          />

          <div className="relative z-10 max-w-2xl text-center space-y-5 animate-in fade-in slide-in-from-bottom-3 duration-700">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-600">
              Paramverse BIO
            </p>

            <h1 className="text-3xl sm:text-4xl md:text-[2.75rem] font-extrabold tracking-tight text-foreground leading-[1.15]">
              Welcome to{" "}
              <span className="text-brand-600">Paramverse BIO</span>
            </h1>

            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-md mx-auto">
              {greeting}
              {displayName ? (
                <>
                  , <span className="font-semibold text-foreground">{displayName}</span>
                </>
              ) : null}
              . Your workspace is ready — use the menu above to get started.
            </p>

            <div className="pt-2 flex items-center justify-center gap-2">
              <span className="h-px w-8 bg-brand-300/80" />
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              <span className="h-px w-8 bg-brand-300/80" />
            </div>
          </div>
        </section>
      </PageShell>
    </AppLayout>
  );
}
