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
      <PageShell>
        <div className="flex flex-1 items-center justify-center min-h-[60vh] px-6">
          <div className="max-w-2xl text-center space-y-5">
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
                  ,{" "}
                  <span className="font-semibold text-foreground">
                    {displayName}
                  </span>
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
        </div>
      </PageShell>
    </AppLayout>
  );
}
