"use client";

import * as React from "react";
import { CrewRadioView } from "@/features/communication";

interface PageProps {
  params: Promise<{ code: string }>;
}

function RadioFallback() {
  return (
    <div className="min-h-[100dvh] bg-background flex items-center justify-center p-4">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-mono uppercase tracking-widest">
          Loading Crew Radio...
        </p>
      </div>
    </div>
  );
}

function RadioPageInner({ params }: PageProps) {
  const { code } = React.use(params);
  return <CrewRadioView roomCode={code} />;
}

export default function RoomRadioPage({ params }: PageProps) {
  return (
    <React.Suspense fallback={<RadioFallback />}>
      <RadioPageInner params={params} />
    </React.Suspense>
  );
}
