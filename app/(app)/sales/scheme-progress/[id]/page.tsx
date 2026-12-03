"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Scheme Progress detail is temporarily disabled for all users. */
export default function SchemeProgressDetailPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/unauthorized");
  }, [router]);

  return (
    <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
      Redirecting…
    </div>
  );
}
