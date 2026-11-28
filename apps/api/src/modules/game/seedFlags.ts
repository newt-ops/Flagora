import type { Db } from 'mongodb';
import { COUNTRIES, type CountryFlag } from '@flagora/core';
import { reloadFlagCache } from './flagCache.js';

export interface SeedResult {
  upserted: number;
  matched: number;
  deleted: number;
  total: number;
}

export async function seedFlags(db: Db): Promise<SeedResult> {
  const collection = db.collection<CountryFlag>('flags');
  await collection.createIndex({ isoCode: 1 }, { unique: true });
  await collection.createIndex({ tier: 1 });

  const allowedIsoCodes = COUNTRIES.map((flag) => flag.isoCode);
  const deleteResult = await collection.deleteMany({
    isoCode: { $nin: allowedIsoCodes },
  });

  const operations = COUNTRIES.map((flag) => ({
    updateOne: {
      filter: { isoCode: flag.isoCode },
      update: { $set: flag },
      upsert: true,
    },
  }));

  const result = await collection.bulkWrite(operations);
  const total = await collection.countDocuments();
  await reloadFlagCache(db);

  return {
    upserted: result.upsertedCount,
    matched: result.matchedCount,
    deleted: deleteResult.deletedCount,
    total,
  };
}
