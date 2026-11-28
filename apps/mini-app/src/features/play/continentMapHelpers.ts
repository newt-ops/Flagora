import type { Continent } from '@flagora/core';

const AMERICAS_COUNTRY_IDS = [
  124, 484, 840, 32, 68, 76, 152, 170, 218, 600, 604, 858, 862, 192, 214, 320, 340, 388, 474, 558,
  591, 630, 659, 662, 670, 780, 796, 332, 222, 328, 740, 84, 188, 44,
];

const EUROPE_COUNTRY_IDS = [
  8, 20, 40, 56, 70, 100, 191, 196, 203, 208, 233, 246, 250, 276, 300, 348, 352, 372, 380, 428, 438,
  440, 442, 470, 492, 499, 528, 578, 616, 620, 642, 643, 674, 688, 703, 705, 724, 752, 756, 792,
  804, 807, 826, 112, 498,
];

const AFRICA_COUNTRY_IDS = [
  12, 24, 204, 72, 86, 108, 120, 132, 140, 148, 174, 178, 180, 226, 231, 232, 262, 266, 270, 288,
  324, 624, 384, 404, 426, 430, 434, 450, 454, 466, 478, 504, 508, 516, 562, 566, 646, 678, 686,
  694, 706, 710, 729, 716, 728, 748, 768, 788, 800, 818, 834, 854, 894,
];

const ASIA_COUNTRY_IDS = [
  4, 31, 50, 51, 64, 96, 104, 116, 156, 268, 275, 356, 360, 364, 368, 392, 398, 400, 408, 410, 414,
  417, 418, 422, 458, 462, 496, 512, 524, 586, 608, 626, 634, 682, 702, 704, 760, 762, 764, 784,
  795, 860, 887,
];

const OCEANIA_COUNTRY_IDS = [36, 242, 583, 584, 520, 554, 585, 598, 882, 90, 776, 548, 798];

const CONTINENT_BY_COUNTRY_ID = new Map<number, Continent>();

for (const id of AMERICAS_COUNTRY_IDS) {
  CONTINENT_BY_COUNTRY_ID.set(id, 'americas');
}
for (const id of EUROPE_COUNTRY_IDS) {
  CONTINENT_BY_COUNTRY_ID.set(id, 'europe');
}
for (const id of AFRICA_COUNTRY_IDS) {
  CONTINENT_BY_COUNTRY_ID.set(id, 'africa');
}
for (const id of ASIA_COUNTRY_IDS) {
  CONTINENT_BY_COUNTRY_ID.set(id, 'asia');
}
for (const id of OCEANIA_COUNTRY_IDS) {
  CONTINENT_BY_COUNTRY_ID.set(id, 'oceania');
}

export function isAntarctica(geoId: string | number | undefined | null): boolean {
  if (geoId === undefined || geoId === null) return false;
  const num = Number(geoId);
  return num === 10;
}

export function getContinentFromGeoId(geoId: string | number | undefined | null): Continent | null {
  if (geoId === undefined || geoId === null) return null;
  const num = Number(geoId);
  if (isNaN(num) || num === 10 || num === 376) return null;
  return CONTINENT_BY_COUNTRY_ID.get(num) ?? null;
}

export interface GeographyStyleConfig {
  fill: string;
  stroke: string;
  strokeWidth: number;
  className: string;
  isClickable: boolean;
}

export function getContinentStyle(
  geoContinent: Continent | null,
  isAntarcticaGeo: boolean,
  selectedContinent: Continent,
): GeographyStyleConfig {
  if (isAntarcticaGeo) {
    return {
      fill: 'rgba(128, 128, 128, 0.12)',
      stroke: 'none',
      strokeWidth: 0,
      className: 'outline-none cursor-default',
      isClickable: false,
    };
  }

  if (selectedContinent === 'world') {
    if (!geoContinent) {
      return {
        fill: 'var(--tg-theme-secondary-bg-color, #232e3c)',
        stroke: 'var(--tg-theme-section-separator-color, rgba(128, 128, 128, 0.25))',
        strokeWidth: 0.5,
        className: 'outline-none cursor-default',
        isClickable: false,
      };
    }
    return {
      fill: 'var(--tg-theme-button-color, #2481cc)',
      stroke: 'var(--tg-theme-button-color, #2481cc)',
      strokeWidth: 0.8,
      className:
        'transition-colors duration-200 outline-none cursor-pointer opacity-40 hover:opacity-75',
      isClickable: true,
    };
  }

  if (geoContinent && selectedContinent === geoContinent) {
    return {
      fill: 'var(--tg-theme-button-color, #2481cc)',
      stroke: 'var(--tg-theme-button-color, #2481cc)',
      strokeWidth: 1.5,
      className: 'transition-colors duration-200 outline-none cursor-pointer hover:opacity-90',
      isClickable: true,
    };
  }

  return {
    fill: 'var(--tg-theme-secondary-bg-color, #232e3c)',
    stroke: 'var(--tg-theme-section-separator-color, rgba(128, 128, 128, 0.25))',
    strokeWidth: 0.5,
    className: geoContinent
      ? 'transition-colors duration-200 outline-none cursor-pointer hover:opacity-70'
      : 'outline-none cursor-default',
    isClickable: geoContinent !== null,
  };
}

export interface ContinentCameraConfig {
  center: [number, number];
  scale: number;
}

export function getContinentCamera(continent: Continent): ContinentCameraConfig {
  switch (continent) {
    case 'africa':
      return { center: [20, 2], scale: 310 };
    case 'europe':
      return { center: [15, 52], scale: 460 };
    case 'asia':
      return { center: [88, 32], scale: 240 };
    case 'americas':
      return { center: [-85, 12], scale: 195 };
    case 'oceania':
      return { center: [142, -22], scale: 340 };
    case 'world':
    default:
      return { center: [0, 15], scale: 140 };
  }
}

export interface ContinentFantasyLore {
  realmName: string;
  subtitle: string;
  countryCount: number;
  loreText: string;
  tag: string;
}

export function getContinentFantasyLore(continent: Continent): ContinentFantasyLore {
  switch (continent) {
    case 'africa':
      return {
        realmName: 'The Sun Realm',
        subtitle: 'Cradle of Civilizations',
        countryCount: 54,
        loreText: 'Golden sands of the Sahara to the snow-capped summits of Kilimanjaro.',
        tag: '54 Sovereign Nations',
      };
    case 'europe':
      return {
        realmName: 'The Old Kingdoms',
        subtitle: 'Castles, Peaks & Fjords',
        countryCount: 44,
        loreText: 'Ancient realms, grand alpine valleys, and legendary seafaring shores.',
        tag: '44 Sovereign Nations',
      };
    case 'asia':
      return {
        realmName: 'The Dragon Steppes',
        subtitle: 'Silk Roads & Eastern Horizons',
        countryCount: 48,
        loreText: 'From Himalayan heights and steppe deserts to tropical archipelagos.',
        tag: '48 Sovereign Nations',
      };
    case 'americas':
      return {
        realmName: 'The Grand Frontier',
        subtitle: 'Arctic Tundra to Andean Cordillera',
        countryCount: 35,
        loreText:
          'Boundless double continents spanned by wild rainforests and towering cordilleras.',
        tag: '35 Sovereign Nations',
      };
    case 'oceania':
      return {
        realmName: 'Pacific Archipelagos',
        subtitle: 'Coral Seas & Southern Aurora',
        countryCount: 14,
        loreText: 'Polynesian star-paths, coral atolls, and the great red heart of Australia.',
        tag: '14 Sovereign Nations',
      };
    case 'world':
    default:
      return {
        realmName: 'Terra Globalis',
        subtitle: 'The Whole Known World',
        countryCount: 195,
        loreText: 'Every nation, territory, and sovereign realm across the seven seas.',
        tag: 'Global Expedition',
      };
  }
}

export interface ContinentAtlasMeta {
  coords: string;
  sampleIsoCodes: string[];
}

export function getContinentAtlasMeta(continent: Continent): ContinentAtlasMeta {
  switch (continent) {
    case 'africa':
      return {
        coords: "08°58'N • 38°45'E",
        sampleIsoCodes: ['et', 'ke', 'ma', 'ng', 'za'],
      };
    case 'asia':
      return {
        coords: "35°41'N • 139°41'E",
        sampleIsoCodes: ['jp', 'kr', 'ps', 'th', 'vn'],
      };
    case 'europe':
      return {
        coords: "48°51'N • 02°21'E",
        sampleIsoCodes: ['fr', 'se', 'it', 'de', 'es'],
      };
    case 'americas':
      return {
        coords: "15°47'S • 47°52'W",
        sampleIsoCodes: ['br', 'ca', 'ar', 'mx', 'co'],
      };
    case 'oceania':
      return {
        coords: "35°16'S • 149°07'E",
        sampleIsoCodes: ['au', 'nz', 'fj', 'pg', 'ws'],
      };
    case 'world':
    default:
      return {
        coords: "00°00'N • 00°00'E",
        sampleIsoCodes: ['jp', 'et', 'br', 'fr', 'au'],
      };
  }
}
