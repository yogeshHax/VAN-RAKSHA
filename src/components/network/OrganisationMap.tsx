"use client";

import { DelhiMap, DEFAULT_LAYERS, type OrgFeatureProps } from "@/components/map/DelhiMap";

export function OrganisationMap({ organisations }: { organisations: OrgFeatureProps[] }) {
  return (
    <div className="relative h-[440px] w-full border-2 border-ink">
      <DelhiMap
        className="absolute inset-0"
        organisations={organisations}
        layers={{ ...DEFAULT_LAYERS, districts: true, nct: true, greens: false, zones: false, cases: false, organisations: true }}
        basemap="vector"
        initialZoom={10.2}
      />
      <div className="absolute bottom-2 left-2 z-10 border border-ink bg-surface px-2 py-1 text-[9.5px] text-ink-3">
        {organisations.length} plotted · approximate coordinates from public addresses
      </div>
    </div>
  );
}
