import * as React from "react";
import { ConvoyMapView } from "@/features/location";

interface MapPageProps {
  params: Promise<{ code: string }>;
}

export default async function ConvoyMapPage({ params }: MapPageProps) {
  const { code } = await params;
  return <ConvoyMapView roomCode={code} />;
}
