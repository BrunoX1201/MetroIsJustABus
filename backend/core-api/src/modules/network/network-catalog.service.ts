import type pg from 'pg';
import { createCatalogueRepository } from './network-catalog.repository.js';

export function createCatalogueService(pool: pg.Pool) {
  const repository = createCatalogueRepository(pool);
  return {
    listLines: repository.listLines,
    getLine: repository.findLine,
    listStops: repository.listStops,
    getStop: repository.findStop,
  };
}
