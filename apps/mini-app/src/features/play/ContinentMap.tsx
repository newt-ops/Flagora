import { memo, useEffect, useRef, useState } from 'react';
import { ComposableMap, Geographies, Geography } from 'react-simple-maps';
import type { Continent } from '@flagora/core';
import worldData from '../../assets/world-110m.json';
import {
  getContinentFromGeoId,
  isAntarctica,
  getContinentStyle,
  getContinentCamera,
  getContinentFantasyLore,
  getContinentAtlasMeta,
} from './continentMapHelpers.js';
import { RotateCcw } from '../../components/ui/icons.js';
import { triggerSelectionHaptic } from '../../telegram/haptics.js';

interface ContinentMapProps {
  selectedContinent: Continent;
  onSelectContinent: (continent: Continent) => void;
}

const geoJsonData = worldData as unknown as string;

export const ContinentMap = memo(function ContinentMap({
  selectedContinent,
  onSelectContinent,
}: ContinentMapProps) {
  const camera = getContinentCamera(selectedContinent);
  const lore = getContinentFantasyLore(selectedContinent);
  const atlasMeta = getContinentAtlasMeta(selectedContinent);

  const panRef = useRef<HTMLDivElement>(null);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });
  const suppressNextClickRef = useRef(false);

  useEffect(() => {
    setPanOffset({ x: 0, y: 0 });
  }, [selectedContinent]);

  useEffect(() => {
    const el = panRef.current;
    if (!el) return;
    el.style.setProperty('--map-pan-x', `${panOffset.x}px`);
    el.style.setProperty('--map-pan-y', `${panOffset.y}px`);
  }, [panOffset]);

  const isPanned = Math.abs(panOffset.x) > 8 || Math.abs(panOffset.y) > 8;
  const showResetHud = selectedContinent !== 'world' || isPanned;

  const handleResetView = () => {
    triggerSelectionHaptic();
    setPanOffset({ x: 0, y: 0 });
    if (selectedContinent !== 'world') {
      onSelectContinent('world');
    }
  };

  return (
    <div className="relative w-full rounded-2xl bg-tg-secondary-bg overflow-hidden shadow-none">
      <div
        onPointerDown={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-map-reset]')) return;
          dragStateRef.current = {
            active: true,
            moved: false,
            startX: e.clientX,
            startY: e.clientY,
            originX: panOffset.x,
            originY: panOffset.y,
          };
          setIsDragging(true);
        }}
        onPointerMove={(e) => {
          if (!dragStateRef.current.active) return;
          const dx = e.clientX - dragStateRef.current.startX;
          const dy = e.clientY - dragStateRef.current.startY;
          if (Math.hypot(dx, dy) > 5) {
            dragStateRef.current.moved = true;
          }
          if (dragStateRef.current.moved) {
            const nextX = Math.max(-90, Math.min(90, dragStateRef.current.originX + dx));
            const nextY = Math.max(-45, Math.min(45, dragStateRef.current.originY + dy));
            setPanOffset({ x: nextX, y: nextY });
          }
        }}
        onPointerUp={() => {
          if (!dragStateRef.current.active) return;
          dragStateRef.current.active = false;
          setIsDragging(false);
          if (dragStateRef.current.moved) {
            suppressNextClickRef.current = true;
            window.setTimeout(() => {
              suppressNextClickRef.current = false;
            }, 60);
          }
        }}
        onPointerCancel={() => {
          dragStateRef.current.active = false;
          setIsDragging(false);
        }}
        className="relative w-full h-[188px] overflow-hidden cursor-grab active:cursor-grabbing touch-none"
      >
        <div className="absolute inset-0 bg-gradient-to-b from-tg-button/10 via-transparent to-tg-button/5 pointer-events-none" />

        <div className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-tg-section/85 backdrop-blur-md text-[10px] font-semibold text-tg-hint pointer-events-none shadow-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-tg-button shrink-0" />
          <span className="tabular-nums">{atlasMeta.coords}</span>
        </div>

        <button
          type="button"
          data-map-reset
          onClick={handleResetView}
          aria-label="Reset map to All World"
          className={`absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-tg-button/20 backdrop-blur-md text-[10.5px] font-bold text-tg-button transition-all duration-200 hover:bg-tg-button/30 active:scale-95 ${
            showResetHud
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 -translate-y-1 pointer-events-none'
          }`}
        >
          <RotateCcw className="w-3 h-3 shrink-0" />
          <span>All World</span>
        </button>

        <div className="absolute bottom-2 right-2.5 z-10 text-[9.5px] font-semibold text-tg-hint/70 pointer-events-none">
          Drag • Tap region
        </div>

        <div
          ref={panRef}
          className={`wizard-map-pan w-full h-full ${isDragging ? 'dragging' : ''}`}
        >
          <ComposableMap
            key={`map-${selectedContinent}`}
            projection="geoNaturalEarth1"
            projectionConfig={{
              center: camera.center,
              scale: camera.scale,
            }}
            className="w-full h-full select-none"
          >
            <Geographies geography={geoJsonData}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  const geoId = geo.id;
                  const antarctica = isAntarctica(geoId);
                  const continent = getContinentFromGeoId(geoId);
                  const geoStyle = getContinentStyle(continent, antarctica, selectedContinent);

                  const handleClick = () => {
                    if (suppressNextClickRef.current) return;
                    if (geoStyle.isClickable && continent) {
                      triggerSelectionHaptic();
                      if (selectedContinent === continent) {
                        onSelectContinent('world');
                      } else {
                        onSelectContinent(continent);
                      }
                    }
                  };

                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      onClick={handleClick}
                      fill={geoStyle.fill}
                      stroke={geoStyle.stroke}
                      strokeWidth={geoStyle.strokeWidth}
                      className={geoStyle.className}
                    />
                  );
                })
              }
            </Geographies>
          </ComposableMap>
        </div>
      </div>

      <div
        key={`info-${selectedContinent}`}
        className="flex items-center justify-between gap-2.5 px-3 py-2.5 bg-tg-section/60 animate-scale-pop"
      >
        <div className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[13.5px] font-bold text-tg-text leading-tight">
              {lore.realmName}
            </span>
            <span className="rounded-full bg-tg-button/15 px-2 py-0.5 text-[10px] font-bold text-tg-button shrink-0">
              {lore.tag}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-tg-hint leading-snug line-clamp-1">
            {lore.loreText}
          </p>
        </div>

        <div className="flex items-center pl-1 shrink-0" aria-hidden="true">
          {atlasMeta.sampleIsoCodes.slice(0, 3).map((isoCode) => (
            <div key={isoCode} className="mini-flag-chip">
              <span className={`fi fi-${isoCode}`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});
