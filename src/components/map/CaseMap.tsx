"use client";

import { useState } from "react";
import { Box } from "lucide-react";
import { DelhiMap, DEFAULT_LAYERS, type BasemapKey, type CaseFeatureProps } from "./DelhiMap";
import { cn } from "@/lib/format";

export function CaseMap({
  caseProps,
  organisations = [],
}: {
  caseProps: CaseFeatureProps;
  organisations?: { id: string; name: string; type: string; latitude: number; longitude: number }[];
}) {
  const [is3D, setIs3D] = useState(false);
  const [basemap, setBasemap] = useState<BasemapKey>("imagery");

  return (
    <div className="relative h-[260px] w-full border border-ink">
      <DelhiMap
        className="absolute inset-0"
        cases={[caseProps]}
        organisations={organisations}
        layers={{ ...DEFAULT_LAYERS, districts: false, nct: true, greens: true, zones: false, cases: true, organisations: true }}
        basemap={basemap}
        is3D={is3D}
        compact
        initialCenter={[caseProps.centroid_lon, caseProps.centroid_lat]}
        initialZoom={14.2}
        selectedCaseId={caseProps.id}
      />
      <div className="absolute left-1.5 top-1.5 z-10 flex items-center gap-1">
        <button
          type="button"
          onClick={() => setBasemap((b) => (b === "imagery" ? "vector" : b === "vector" ? "terrain" : "imagery"))}
          className="border border-ink bg-surface px-1.5 py-0.5 text-[10px] text-ink-2 backdrop-blur hover:text-ink"
        >
          {basemap}
        </button>
        <button
          type="button"
          onClick={() => setIs3D((v) => !v)}
          className={cn(
            "flex items-center gap-1 border border-ink bg-surface px-1.5 py-0.5 text-[10px] backdrop-blur",
            is3D ? "text-canopy" : "text-ink-2 hover:text-ink"
          )}
        >
          <Box className="h-3 w-3" /> {is3D ? "3D" : "2D"}
        </button>
      </div>
    </div>
  );
}
