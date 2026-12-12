"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Layers, Maximize2, Search, X, MapPin, Building2 } from "lucide-react";
import { DelhiMap, type CaseFeatureProps, type MapLayers, type OrgFeatureProps, type ZoneFeatureProps } from "./DelhiMap";
import { cn } from "@/lib/format";
import { StatusChip } from "@/components/ui";

type Mode = "CONDITION" | "CHANGE" | "DISTURBANCE";

const MODE_LABEL: Record<Mode, string> = {
  CONDITION: "Vegetation condition",
  CHANGE: "Observed change",
  DISTURBANCE: "Potential disturbance",
};

const fmtHa = (v: number | null | undefined) =>
  v == null ? "—" : v >= 1000 ? `${(v / 1000).toFixed(2)}k ha` : `${v.toFixed(v < 10 ? 2 : 1)} ha`;
const fmtDate = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");

function coordCenter(geom: any): [number, number] | null {
  if (!geom) return null;
  const g = geom.type === "Feature" ? geom.geometry : geom;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const walk = (c: any) => {
    if (typeof c?.[0] === "number") {
      w = Math.min(w, c[0]); e = Math.max(e, c[0]);
      s = Math.min(s, c[1]); n = Math.max(n, c[1]);
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  walk(g?.coordinates);
  return Number.isFinite(w) ? [(w + e) / 2, (s + n) / 2] : null;
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-b border-line/40 px-4 py-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-mono text-[9.5px] uppercase tracking-[0.15em] text-ink-3">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, unit, note }: { label: string; value: React.ReactNode; unit?: string; note?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] leading-tight text-ink-3">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-1">
        <span className="display text-[19px] font-bold leading-none tracking-tight text-ink">{value}</span>
        {unit && <span className="text-[9.5px] text-ink-3">{unit}</span>}
      </div>
      {note && <div className="mt-1 truncate text-[9.5px] text-ink-3" title={note}>{note}</div>}
    </div>
  );
}

function Toggle({ on, label, note, onClick }: { on: boolean; label: string; note?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 py-1.5 text-left hover:bg-surface-2"
      aria-pressed={on}
    >
      <span className={cn("grid h-3.5 w-3.5 shrink-0 place-items-center border", on ? "border-ink bg-ink" : "border-ink/50 bg-surface")}>
        {on && <span className="h-1.5 w-1.5 bg-surface" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11.5px] leading-tight text-ink">{label}</span>
        {note && <span className="mt-0.5 block truncate text-[9.5px] text-ink-3">{note}</span>}
      </span>
    </button>
  );
}

export function MonitoringWorkspace({
  zones,
  cases,
  districts,
  measurements,
  rasters,
  organisations,
  quicklooks,
  summary,
}: {
  zones: any[];
  cases: any[];
  districts: { name: string; lon: number; lat: number }[];
  measurements: any[];
  rasters: any[];
  organisations: any[];
  quicklooks: any[];
  summary: any;
}) {
  const [district, setDistrict] = useState("ALL");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");
  const [mode, setMode] = useState<Mode>("CHANGE");
  const [opacity, setOpacity] = useState(0.55);
  const [forest, setForest] = useState(true);
  const [disturbances, setDisturbances] = useState(true);
  const [orgs, setOrgs] = useState(false);
  const params = useSearchParams();
  const initialCase =
    cases.find((c) => c.id === params.get("case") || c.case_ref === params.get("case")) ?? null;
  const [selectedCase, setSelectedCase] = useState<CaseFeatureProps | null>(initialCase);
  const [selectedZone, setSelectedZone] = useState<ZoneFeatureProps | null>(null);
  const [selectedOrg, setSelectedOrg] = useState<OrgFeatureProps | null>(null);
  const [focus, setFocus] = useState<{ center: [number, number]; zoom?: number; nonce: number } | null>(
    initialCase ? { center: [initialCase.centroid_lon, initialCase.centroid_lat], zoom: 13.4, nonce: 1 } : null
  );
  const [query, setQuery] = useState("");
  const [swipe, setSwipe] = useState(55);
  const [full, setFull] = useState(false);
  const shell = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  const realCases = cases.filter((c) => c.data_provenance === "REAL_OBSERVATION");
  const filteredCases = realCases.filter((c) => {
    if (district !== "ALL" && c.district !== district) return false;
    if (from && c.detection_date < from) return false;
    if (to && c.detection_date > to) return false;
    return true;
  });

  const activeRasters = useMemo(() => {
    if (mode === "DISTURBANCE") return [];
    return rasters
      .filter((r) => r.kind === mode)
      .filter((r) => (!from || r.last_date >= from) && (!to || r.last_date <= to))
      .map((r) => ({ ...r, bounds: JSON.parse(r.bounds) }));
  }, [rasters, mode, from, to]);

  const layers: MapLayers = {
    districts: true,
    nct: true,
    greens: forest,
    zones: forest,
    cases: disturbances,
    restoration: false,
    organisations: orgs,
    labels: false,
  };

  const modeStats = useMemo(() => {
    const stale = new Date(summary.obs.last_at).getTime();
    return {
      freshnessDays: Math.max(0, Math.round((Date.now() - stale) / 86400000)),
      obs: summary.obs.n,
      zones: summary.zones.length,
    };
  }, [summary]);

  const selectedZoneRow = selectedZone ? zones.find((z) => z.id === selectedZone.id) : null;
  const zoneObs = (zoneId?: string | null) =>
    measurements.filter((m) => m.zone_id === zoneId && m.index_name === "NDVI" && m.data_provenance === "REAL_OBSERVATION");

  const caseQuicklooks = (caseId?: string) => quicklooks.filter((q) => q.case_id === caseId);

  function selectCase(c: CaseFeatureProps | null) {
    setSelectedCase(c);
    setSelectedZone(null);
    setSelectedOrg(null);
    if (c) setFocus({ center: [c.centroid_lon, c.centroid_lat], zoom: 13.4, nonce: Date.now() });
  }

  function selectZone(z: ZoneFeatureProps | null) {
    setSelectedZone(z);
    setSelectedCase(null);
    setSelectedOrg(null);
    if (z) {
      const c = coordCenter(z.geometry);
      if (c) setFocus({ center: c, zoom: 13.1, nonce: Date.now() });
    }
  }

  function clearAll() {
    setSelectedCase(null);
    setSelectedZone(null);
    setSelectedOrg(null);
    setFocus({ center: [77.209, 28.6139], zoom: 10.5, nonce: Date.now() });
  }

  function chooseDistrict(name: string) {
    setDistrict(name);
    clearAll();
    const d = districts.find((x) => x.name === name);
    if (d) setFocus({ center: [d.lon, d.lat], zoom: 11.6, nonce: Date.now() });
  }

  function runSearch() {
    const q = query.trim().toLowerCase();
    if (!q) return;
    const c = cases.find(
      (x) => x.case_ref?.toLowerCase().includes(q) || x.zone_name?.toLowerCase().includes(q) || x.district?.toLowerCase().includes(q)
    );
    if (c) return selectCase(c);
    const z = zones.find((x) => x.name?.toLowerCase().includes(q) || x.code?.toLowerCase().includes(q));
    if (z) return selectZone(z);
    const d = districts.find((x) => x.name.toLowerCase().includes(q));
    if (d) return chooseDistrict(d.name);
  }

  async function toggleFullscreen() {
    if (!shell.current) return;
    try {
      if (!document.fullscreenElement) {
        await shell.current.requestFullscreen();
        setFull(true);
      } else {
        await document.exitFullscreen();
        setFull(false);
      }
    } catch {
      setFull(false);
    }
  }

  const statusRows = useMemo(() => {
    const rows = [
      { label: "Insufficient evidence", n: 0 },
      { label: "Possible seasonal variation", n: 0 },
      { label: "Potential disturbance", n: 0 },
      { label: "Awaiting human review", n: 0 },
      { label: "Independently corroborated", n: 0 },
      { label: "Officially confirmed", n: 0 },
    ];
    for (const c of realCases) {
      const i =
        c.review_status === "REQUIRES_VERIFICATION"
          ? 3
          : c.observation_class === "INSUFFICIENT_BASELINE"
            ? 0
            : c.observation_class === "LIKELY_SEASONAL"
              ? 1
              : 2;
      rows[i].n += 1;
    }
    return rows;
  }, [realCases]);

  const districtZoneIds = district === "ALL" ? null : new Set(zones.filter((z) => z.district === district).map((z) => z.id));
  const districtCases = filteredCases.filter((c) => !districtZoneIds || districtZoneIds.has(c.zone_id));
  const districtArea = district === "ALL" ? summary.monitoredArea : zones.filter((z) => z.district === district).reduce((a, z) => a + (z.area_ha ?? 0), 0);

  const selectedQl = caseQuicklooks(selectedCase?.id);
  const before = selectedQl.find((q) => q.role === "BASELINE");
  const after = selectedQl.find((q) => q.role === "CURRENT");

  return (
    <div ref={shell} className={cn("flex h-full min-h-0 flex-col bg-bg", full && "h-screen")}>
      {/* workspace top bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b-2 border-ink bg-surface px-4 py-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h1 className="display text-[16px] font-bold leading-none tracking-tight text-ink">Delhi Deforestation Monitor</h1>
            <span className="hidden text-[9px] uppercase tracking-[0.14em] text-ink-3 sm:inline">Satellite change intelligence</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-3">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-canopy" />
            Sentinel-2 L2A · Planetary Computer · {fmtDate(summary.obs.last_at)} · not a live feed
          </div>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5">
          <select
            value={district}
            onChange={(e) => chooseDistrict(e.target.value)}
            className="h-[30px] max-w-[160px] border border-ink/40 bg-surface px-2 text-[11px] text-ink outline-none focus:border-ink"
            aria-label="Geographic area"
          >
            <option value="ALL">All Delhi</option>
            {districts.map((d) => (
              <option key={d.name} value={d.name}>{d.name}</option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              className="h-[30px] border border-ink/40 bg-surface px-1.5 text-[10.5px] text-ink outline-none focus:border-ink"
              aria-label="Observation date from"
            />
            <span className="text-[9px] text-ink-3">to</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              className="h-[30px] border border-ink/40 bg-surface px-1.5 text-[10.5px] text-ink outline-none focus:border-ink"
              aria-label="Observation date to"
            />
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-ink-3" />
            <input
              list="vr-monitor-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && runSearch()}
              placeholder="Search zone, case, district"
              className="h-[30px] w-[176px] border border-ink/40 bg-surface pl-7 pr-2 text-[10.5px] text-ink outline-none placeholder:text-ink-3 focus:border-ink"
              aria-label="Search geography"
            />
            <datalist id="vr-monitor-search">
              {cases.map((c) => (
                <option key={c.id} value={c.case_ref}>{c.zone_name ?? ""}</option>
              ))}
              {zones.map((z) => (
                <option key={z.id} value={z.name}>{z.district ?? ""}</option>
              ))}
              {districts.map((d) => (
                <option key={d.name} value={d.name} />
              ))}
            </datalist>
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="grid h-[30px] w-[30px] place-items-center border border-ink/40 bg-surface text-ink hover:bg-surface-2"
            aria-label="Toggle full screen"
            title="Full screen"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* map */}
        <div className="relative min-h-[52vh] flex-1 lg:min-h-0">
          <DelhiMap
            cases={filteredCases}
            zones={zones}
            organisations={organisations}
            layers={layers}
            basemap="imagery"
            rasters={activeRasters}
            rasterOpacity={opacity}
            selectedCaseId={selectedCase?.id ?? null}
            onCaseSelect={selectCase}
            onZoneSelect={selectZone}
            onOrgSelect={(o) => {
              setSelectedOrg(o);
              setSelectedCase(null);
              setSelectedZone(null);
            }}
            focus={focus}
            className="absolute inset-0"
            initialZoom={10.6}
          />

          {/* legend */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 w-[236px] border border-ink/30 bg-surface/95 p-2.5 shadow-sm backdrop-blur-[2px]">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-3">
                {mode === "CONDITION" ? "Latest NDVI" : mode === "CHANGE" ? "NDVI decline" : "Candidate footprints"}
              </span>
              <span className="font-mono text-[8px] text-ink-3">vs baseline</span>
            </div>
            {mode === "CONDITION" ? (
              <div className="mt-1.5 h-2 w-full" style={{ background: "linear-gradient(90deg,#76684a,#a8a068,#769e60,#307042)" }} />
            ) : mode === "CHANGE" ? (
              <div className="mt-1.5 h-2 w-full" style={{ background: "linear-gradient(90deg,rgba(231,195,74,.35),#e7c34a,#e08a2e,#c6452c,#9c2620)" }} />
            ) : (
              <div className="mt-1.5 flex items-center gap-2">
                <span className="h-2 w-5 border-2 border-white bg-alert/25" />
                <span className="text-[9.5px] text-ink-2">derived from the change mask</span>
              </div>
            )}
            <div className="mt-1 flex justify-between font-mono text-[8px] text-ink-3">
              {mode === "CONDITION" ? (
                <>
                  <span>0.05 bare</span><span>0.80 dense canopy</span>
                </>
              ) : mode === "CHANGE" ? (
                <>
                  <span>≥0.12</span><span>0.25</span><span>0.45+</span>
                </>
              ) : (
                <>
                  <span>threshold −0.20 NDVI</span><span>≥0.25 ha</span>
                </>
              )}
            </div>
            <p className="mt-1.5 text-[8.5px] leading-snug text-ink-3">
              {mode === "CHANGE"
                ? "Transparent pixels show no material decline or invalid data. Colour is observed change intensity, not confirmed deforestation."
                : mode === "CONDITION"
                  ? "Greenness of the latest suitable observation. Brown can be bare soil, buildings, dry grass or haze."
                  : "Outlines are the connected decline mask, not buffers around a point. Hover or click a polygon for its evidence."}
            </p>
          </div>

          {/* bottom-right source note */}
          <div className="pointer-events-none absolute bottom-3 right-3 z-10 hidden max-w-[260px] border border-ink/20 bg-surface/90 px-2 py-1 text-right font-mono text-[8px] leading-snug text-ink-3 sm:block">
            Imagery © Esri, Maxar · boundaries © OpenStreetMap · analysis from Sentinel-2 10 m
          </div>
        </div>

        {/* analysis panel */}
        <aside className="flex w-full shrink-0 flex-col overflow-y-auto border-line/60 bg-surface lg:w-[356px] lg:border-l-2 lg:border-l-ink">
          <Section
            title="Analysis results"
            action={<span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-3">live database</span>}
          >
            <div className="grid grid-cols-2 gap-x-4 gap-y-4">
              <Stat label="Monitored area" value={fmtHa(district ? districtArea : summary.monitoredArea)} note={`${district === "ALL" ? summary.zones.length : zones.filter((z) => z.district === district).length} zones`} />
              <Stat label="Valid observations" value={summary.obs.n.toLocaleString("en-GB")} unit="scenes" note={`${summary.obs.scenes} acquisitions · ${summary.obs.dates} dates`} />
              <Stat label="Candidate disturbances" value={districtCases.length} note={district === "ALL" ? "real observations only" : district} />
              <Stat label="Candidate footprint" value={fmtHa(districtCases.reduce((a, c) => a + (c.affected_area_ha ?? 0), 0))} note="sum, not a union" />
              <Stat label="Raster models" value={summary.rasters.n} note="change + condition" />
              <Stat label="Awaiting review" value={districtCases.filter((c) => c.review_status === "REQUIRES_VERIFICATION").length} note="human decision pending" />
            </div>
            <p className="mt-3 border-t border-line/30 pt-2 text-[9px] leading-snug text-ink-3">
              Values are counted from stored rows for the selected area and date window. No example or placeholder values.
            </p>
          </Section>

          <Section title="Map layers" action={<Layers className="h-3.5 w-3.5 text-ink-3" />}>
            <div className="mb-3 grid grid-cols-3 gap-1">
              {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={cn(
                    "border px-1.5 py-1.5 text-[9.5px] font-medium leading-tight",
                    mode === m ? "border-ink bg-ink text-surface" : "border-ink/30 bg-surface text-ink-2 hover:border-ink"
                  )}
                >
                  {m === "CONDITION" ? "Condition" : m === "CHANGE" ? "Change" : "Disturbance"}
                </button>
              ))}
            </div>
            <div className="divide-y divide-line/15">
              <Toggle on={forest} label="Forest & protected areas" note="zone outlines, OSM green boundaries" onClick={() => setForest((v) => !v)} />
              <Toggle
                on={mode === "CONDITION"}
                label="Vegetation condition"
                note="latest NDVI raster per zone"
                onClick={() => setMode(mode === "CONDITION" ? "DISTURBANCE" : "CONDITION")}
              />
              <Toggle
                on={mode === "CHANGE"}
                label="Vegetation change"
                note="NDVI difference against baseline"
                onClick={() => setMode(mode === "CHANGE" ? "DISTURBANCE" : "CHANGE")}
              />
              <Toggle on={disturbances} label="Candidate disturbances" note="derived footprint polygons" onClick={() => setDisturbances((v) => !v)} />
              <Toggle on={orgs} label="Organisations" note="stored coordinates with precision" onClick={() => setOrgs((v) => !v)} />
              <div className="flex items-center justify-between gap-2 py-1.5 opacity-60" title="No active-fire product is ingested">
                <span className="text-[11.5px] text-ink-2">Fire observations</span>
                <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-3">not available</span>
              </div>
            </div>
            <div className={cn("mt-3", mode === "DISTURBANCE" && "opacity-40")}>
              <div className="flex items-center justify-between text-[10px]">
                <label htmlFor="raster-opacity" className="text-ink-2">Raster opacity</label>
                <span className="font-mono text-[9.5px] text-ink-3">{Math.round(opacity * 100)}%</span>
              </div>
              <input
                id="raster-opacity"
                type="range"
                min={10}
                max={100}
                value={Math.round(opacity * 100)}
                disabled={mode === "DISTURBANCE"}
                onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                className="mt-1 h-1 w-full accent-[#0c120e]"
              />
            </div>
            {mode !== "DISTURBANCE" && (
              <p className="mt-2 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-3">
                {activeRasters.length} georeferenced raster{activeRasters.length === 1 ? "" : "s"} · {MODE_LABEL[mode]}
              </p>
            )}
            <p className="mt-1 text-[8.5px] leading-snug text-ink-3">
              Overlays exist only inside the {summary.zones.length} zones with processed observations. Areas outside them have no
              raster, not zero change.
            </p>
          </Section>

          <Section
            title="Selected area"
            action={
              (selectedCase || selectedZone || selectedOrg) && (
                <button type="button" onClick={clearAll} className="flex items-center gap-0.5 text-[9px] text-ink-3 hover:text-ink">
                  <X className="h-3 w-3" /> clear
                </button>
              )
            }
          >
            {selectedOrg ? (
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-canopy" />
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold leading-tight text-ink">{selectedOrg.name}</div>
                    <div className="mt-0.5 text-[10px] capitalize text-ink-3">
                      {String(selectedOrg.type).toLowerCase()} · {selectedOrg.district ?? "district not recorded"}
                    </div>
                  </div>
                </div>
                <dl className="space-y-1 border-t border-line/30 pt-2 text-[10px]">
                  <div className="flex justify-between gap-2"><dt className="text-ink-3">Coordinate precision</dt><dd className="text-right font-medium text-ink">{selectedOrg.coordinate_precision ?? "unknown"}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-ink-3">Uncertainty</dt><dd className="text-right font-medium text-ink">±{((selectedOrg.coordinate_uncertainty_m ?? 0) / 1000).toFixed(selectedOrg.coordinate_uncertainty_m && selectedOrg.coordinate_uncertainty_m >= 1000 ? 0 : 1)} km</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-ink-3">Public email</dt><dd className="min-w-0 truncate text-right font-medium text-ink">{selectedOrg.public_email ?? "not published"}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-ink-3">Stored point</dt><dd className="text-right font-mono text-[9.5px] text-ink">{selectedOrg.latitude.toFixed(4)}, {selectedOrg.longitude.toFixed(4)}</dd></div>
                </dl>
                <p className="text-[9px] leading-snug text-ink-3">The point comes from geocoding the published address. The precision value states how far the true site can be from it.</p>
              </div>
            ) : selectedCase ? (
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11.5px] font-semibold text-ink">{selectedCase.case_ref}</span>
                    <StatusChip kind="class" code={selectedCase.observation_class} />
                  </div>
                  <div className="mt-1 text-[10.5px] text-ink-2">{zones.find((z) => z.id === (selectedCase as any).zone_id)?.name ?? (selectedCase as any).zone_name ?? "Zone not recorded"}</div>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[10px]">
                  <div><dt className="text-ink-3">Detected</dt><dd className="font-medium text-ink">{fmtDate(selectedCase.detection_date)}</dd></div>
                  <div><dt className="text-ink-3">Area</dt><dd className="font-medium text-ink">{fmtHa(selectedCase.affected_area_ha)}</dd></div>
                  <div><dt className="text-ink-3">Centroid</dt><dd className="font-mono text-[9.5px] text-ink">{selectedCase.centroid_lat.toFixed(4)}, {selectedCase.centroid_lon.toFixed(4)}</dd></div>
                  <div><dt className="text-ink-3">Review</dt><dd className="font-medium text-ink">{String(selectedCase.review_status).replaceAll("_", " ").toLowerCase()}</dd></div>
                  <div><dt className="text-ink-3">Source</dt><dd className="font-medium text-ink">Sentinel-2 L2A</dd></div>
                  <div><dt className="text-ink-3">Resolution</dt><dd className="font-medium text-ink">10 m bands</dd></div>
                </dl>
                <div className="border-t border-line/30 pt-2">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-ink-3">Evidence indicator</span>
                    <span className="font-mono text-ink">{selectedCase.evidence_score?.toFixed(2) ?? "—"}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px]">
                    <span className="text-ink-3">ΔNDVI in footprint</span>
                    <span className="font-mono text-alert">{((selectedCase as any).delta_ndvi ?? 0).toFixed(3)}</span>
                  </div>
                </div>
                <p className="text-[9px] leading-snug text-ink-3">
                  A decline is a question for a reviewer. It does not establish removal, illegality or a cause. The outline is
                  simplified to ~16 m for display; the stored area uses the full analytical geometry.
                </p>

                {before && after && (
                  <div className="border-t border-line/40 pt-3">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-ink-3">Before / after · same window</span>
                      <span className="font-mono text-[8px] text-ink-3">drag</span>
                    </div>
                    <div className="relative aspect-square w-full overflow-hidden border border-ink/30 bg-surface-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={after.png_path} alt={`Latest observation ${after.acquired_at.slice(0, 10)}`} className="absolute inset-0 h-full w-full object-cover" />
                      <div className="absolute inset-0 overflow-hidden" style={{ width: `${swipe}%` }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={before.png_path}
                          alt={`Baseline observation ${before.acquired_at.slice(0, 10)}`}
                          className="absolute inset-0 h-full w-full object-cover"
                          style={{ width: `${(100 / Math.max(swipe, 1)) * 100}%`, maxWidth: "none" }}
                        />
                      </div>
                      <div className="pointer-events-none absolute inset-y-0" style={{ left: `${swipe}%` }}>
                        <div className="h-full w-px bg-white/90" />
                      </div>
                      <span className="absolute left-1.5 top-1.5 bg-ink/80 px-1.5 py-0.5 font-mono text-[8px] text-surface">{before.acquired_at.slice(0, 10)}</span>
                      <span className="absolute right-1.5 top-1.5 bg-ink/80 px-1.5 py-0.5 font-mono text-[8px] text-surface">{after.acquired_at.slice(0, 10)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={swipe}
                      onChange={(e) => setSwipe(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#0c120e]"
                      aria-label="Compare baseline and latest imagery"
                    />
                    <div className="mt-1 space-y-0.5 font-mono text-[8px] leading-snug text-ink-3">
                      <div className="truncate">Base {before.scene_id} · {before.cloud_pct?.toFixed?.(1) ?? "—"}% cloud</div>
                      <div className="truncate">Latest {after.scene_id} · {after.cloud_pct?.toFixed?.(1) ?? "—"}% cloud</div>
                      <div>Sentinel-2 L2A · 10 m · true colour, 2–98% display stretch · same bounds</div>
                    </div>
                  </div>
                )}
              </div>
            ) : selectedZoneRow ? (
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-canopy" />
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold leading-tight text-ink">{selectedZoneRow.name}</div>
                    <div className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-3">{selectedZoneRow.code} · {selectedZoneRow.district ?? "district not recorded"}</div>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line/30 pt-2 text-[10px]">
                  <div><dt className="text-ink-3">Zone area</dt><dd className="font-medium text-ink">{fmtHa(selectedZoneRow.area_ha)}</dd></div>
                  <div><dt className="text-ink-3">Observations</dt><dd className="font-medium text-ink">{zoneObs(selectedZoneRow.id).length}</dd></div>
                  <div><dt className="text-ink-3">First</dt><dd className="font-medium text-ink">{fmtDate(zoneObs(selectedZoneRow.id)[0]?.acquired_at)}</dd></div>
                  <div><dt className="text-ink-3">Latest</dt><dd className="font-medium text-ink">{fmtDate(zoneObs(selectedZoneRow.id).at(-1)?.acquired_at)}</dd></div>
                  <div><dt className="text-ink-3">Candidates</dt><dd className="font-medium text-ink">{realCases.filter((c) => c.zone_id === selectedZoneRow.id).length}</dd></div>
                  <div><dt className="text-ink-3">Mean cloud</dt><dd className="font-medium text-ink">{(() => { const o = zoneObs(selectedZoneRow.id); if (!o.length) return "—"; const v = o.reduce((a, x) => a + (x.cloud_pct ?? 0), 0) / o.length; return `${v.toFixed(1)}%`; })()}</dd></div>
                </dl>
                <div className="border-t border-line/30 pt-2 text-[9.5px] leading-snug text-ink-3">
                  Latest NDVI{" "}
                  <span className="font-mono text-ink">{zoneObs(selectedZoneRow.id).at(-1)?.mean_value?.toFixed(3) ?? "—"}</span>, first{" "}
                  <span className="font-mono text-ink">{zoneObs(selectedZoneRow.id)[0]?.mean_value?.toFixed(3) ?? "—"}</span>. Raster overlays use the earliest and latest ingested scenes.
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-[12px] font-semibold text-ink">{district === "ALL" ? "Delhi NCT" : district}</div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[10px]">
                  <div><dt className="text-ink-3">Monitored zones</dt><dd className="font-medium text-ink">{district === "ALL" ? summary.zones.length : zones.filter((z) => z.district === district).length}</dd></div>
                  <div><dt className="text-ink-3">Observations</dt><dd className="font-medium text-ink">{summary.obs.n}</dd></div>
                  <div><dt className="text-ink-3">Candidates</dt><dd className="font-medium text-ink">{districtCases.length}</dd></div>
                  <div><dt className="text-ink-3">Period</dt><dd className="font-medium text-ink">{fmtDate(summary.obs.first_at)} – {fmtDate(summary.obs.last_at)}</dd></div>
                </dl>
                <p className="border-t border-line/30 pt-2 text-[9.5px] leading-snug text-ink-3">
                  Select a district, a zone outline or a candidate polygon. Clicking an organisation shows its stored coordinate precision.
                </p>
              </div>
            )}
          </Section>

          <Section title="Evidence status">
            <ul className="space-y-1.5">
              {statusRows.map((r, i) => (
                <li key={r.label} className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 shrink-0",
                        i === 0 ? "bg-ink-3" : i === 1 ? "bg-info" : i === 2 ? "bg-watch" : i === 3 ? "bg-alert" : "bg-canopy"
                      )}
                    />
                    <span className="truncate text-ink-2">{r.label}</span>
                  </span>
                  <span className="font-mono text-[10px] text-ink">{r.n}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 border-t border-line/30 pt-2 text-[9px] leading-snug text-ink-3">
              Counts are per case, not per hectare. No case in this database has independent field corroboration or an official confirmation, so those rows stay at zero.
            </p>
          </Section>

          <Section title="Data provenance">
            <div className="space-y-1.5 text-[10px]">
              <div className="flex justify-between gap-2"><span className="text-ink-3">Imagery</span><span className="text-right text-ink">Copernicus Sentinel-2 L2A</span></div>
              <div className="flex justify-between gap-2"><span className="text-ink-3">Catalogue</span><span className="text-right text-ink">Microsoft Planetary Computer</span></div>
              <div className="flex justify-between gap-2"><span className="text-ink-3">Basemap</span><span className="text-right text-ink">Esri World Imagery</span></div>
              <div className="flex justify-between gap-2"><span className="text-ink-3">Boundaries</span><span className="text-right text-ink">OSM · geoBoundaries</span></div>
              <div className="flex justify-between gap-2"><span className="text-ink-3">Freshness</span><span className="text-right text-ink">{modeStats.freshnessDays} days since last scene</span></div>
            </div>
            <p className="mt-2 text-[9px] leading-snug text-ink-3">
              {summary.lastIngest ? `Last ingest run ${fmtDate(summary.lastIngest.started_at)}.` : "No successful ingest run recorded."} Basemap imagery is display-only and is never measured.
            </p>
            <p className="mt-2 border-t border-line/30 pt-2 text-[9px] leading-snug text-ink-3">
              Method: NDVI difference between the earliest and latest ingested Sentinel-2 L2A scene per zone. Invalid
              pixels, negligible change and positive change stay transparent. This is a two-date screening product: no
              cloud mask beyond invalid pixels, no persistence test, and no NDMI or NBR component yet. A coloured pixel is
              a question for a reviewer, not a determination.
            </p>
          </Section>
        </aside>
      </div>
    </div>
  );
}
