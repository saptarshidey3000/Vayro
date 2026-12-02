"use client";

import * as React from "react";
import { ConvoyMapView } from "@/features/location";

interface MapPageProps {
  params: Promise<{ code: string }>;
}

function ConvoyMapLoader({ params }: MapPageProps) {
  const { code } = React.use(params);
  return <ConvoyMapView roomCode={code} />;
}

export default function ConvoyMapPage({ params }: MapPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-[100dvh] bg-background flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <div className="h-7 w-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-mono uppercase tracking-widest">
              Loading Convoy Map...
            </p>
          </div>
        </div>
      }
    >
      <ConvoyMapLoader params={params} />
    </React.Suspense>
  );
}
