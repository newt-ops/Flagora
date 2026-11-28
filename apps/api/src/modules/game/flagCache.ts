import type { Db } from 'mongodb';
import type { CountryFlag, Continent } from '@flagora/core';
import { COUNTRIES } from '@flagora/core';

let inMemoryFlags: CountryFlag[] | null = null;
let flagsByIso = new Map<string, CountryFlag>();
let flagsByTier = new Map<number, CountryFlag[]>();
let flagsByContinent = new Map<Continent, CountryFlag[]>();

function isExcludedCountry(flag: Pick<CountryFlag, 'isoCode' | 'name'>): boolean {
  const iso = flag.isoCode.trim().toLowerCase();
  const name = flag.name.trim().toLowerCase();
  return iso === 'il' || name.includes('israel');
}

function populateIndexMaps(flags: CountryFlag[]): void {
  const sanitizedFlags = flags.filter((f) => !isExcludedCountry(f));
  inMemoryFlags = [...sanitizedFlags];
  flagsByIso = new Map();
  flagsByTier = new Map([
    [1, []],
    [2, []],
    [3, []],
    [4, []],
  ]);
  flagsByContinent = new Map();

  for (const flag of sanitizedFlags) {
    flagsByIso.set(flag.isoCode, flag);
    const tierList = flagsByTier.get(flag.tier) ?? [];
    tierList.push(flag);
    flagsByTier.set(flag.tier, tierList);

    if (flag.continent) {
      const contList = flagsByContinent.get(flag.continent as Continent) ?? [];
      contList.push(flag);
      flagsByContinent.set(flag.continent as Continent, contList);
    }
  }
}

export async function initFlagCache(db?: Db): Promise<CountryFlag[]> {
  if (db) {
    try {
      await db.collection<CountryFlag>('flags').deleteMany({
        $or: [{ isoCode: { $in: ['il', 'IL'] } }, { name: /^israel$/i }],
      });
      const flagsFromDb = await db.collection<CountryFlag>('flags').find().toArray();
      if (flagsFromDb.length > 0) {
        populateIndexMaps(flagsFromDb);
        return inMemoryFlags!;
      }
    } catch {
      void 0;
    }
  }

  if (!inMemoryFlags) {
    populateIndexMaps(COUNTRIES);
  }
  return inMemoryFlags!;
}

export async function reloadFlagCache(db: Db): Promise<{ count: number }> {
  const flagsFromDb = await db.collection<CountryFlag>('flags').find().toArray();
  if (flagsFromDb.length > 0) {
    populateIndexMaps(flagsFromDb);
    return { count: inMemoryFlags!.length };
  }
  populateIndexMaps(COUNTRIES);
  return { count: inMemoryFlags!.length };
}

export function getCachedFlags(): CountryFlag[] {
  if (!inMemoryFlags) {
    populateIndexMaps(COUNTRIES);
  }
  return inMemoryFlags!;
}

export function getCachedFlagsByContinent(continent?: Continent | string): CountryFlag[] {
  const normalized =
    typeof continent === 'string' ? (continent.trim().toLowerCase() as Continent) : undefined;
  if (!normalized || normalized === 'world') {
    return getCachedFlags();
  }
  if (!inMemoryFlags) {
    populateIndexMaps(COUNTRIES);
  }
  return flagsByContinent.get(normalized) ?? [];
}

export function getCachedFlagsByTier(tier: number): CountryFlag[] {
  if (!inMemoryFlags) {
    populateIndexMaps(COUNTRIES);
  }
  return flagsByTier.get(tier) ?? [];
}

export function getCachedFlagByIso(isoCode: string): CountryFlag | undefined {
  if (!inMemoryFlags) {
    populateIndexMaps(COUNTRIES);
  }
  return flagsByIso.get(isoCode);
}

export function resetFlagCache(): void {
  inMemoryFlags = null;
  flagsByIso.clear();
  flagsByTier.clear();
  flagsByContinent.clear();
}
