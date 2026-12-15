import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { SearchCardsDto } from './search-cards.dto';

// Same options as the global ValidationPipe in main.ts
const check = async (query: Record<string, unknown>) => {
  const dto = plainToInstance(SearchCardsDto, query);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return { dto, errors };
};

describe('SearchCardsDto', () => {
  it('accepts a name query and converts limit to a number', async () => {
    const { dto, errors } = await check({ q: '  Lightning ', limit: '20' });
    expect(errors).toHaveLength(0);
    expect(dto.q).toBe('Lightning');
    expect(dto.limit).toBe(20);
  });

  it('requires q', async () => {
    const { errors } = await check({});
    expect(errors.map((e) => e.property)).toContain('q');
  });

  it('accepts oracleId without q', async () => {
    const { errors } = await check({ oracleId: '4457ed35-7c10-48c8-9776-456485fdf070' });
    expect(errors).toHaveLength(0);
  });

  it('rejects an oracleId that is not a UUID', async () => {
    const { errors } = await check({ oracleId: 'bolt' });
    expect(errors.map((e) => e.property)).toContain('oracleId');
  });

  it('rejects an empty q after trimming', async () => {
    const { errors } = await check({ q: '   ' });
    expect(errors.map((e) => e.property)).toContain('q');
  });

  it('needs at least 3 characters of q after trimming', async () => {
    const short = await check({ q: ' li ' });
    expect(short.errors.map((e) => e.property)).toContain('q');
    expect(JSON.stringify(short.errors[0].constraints)).toContain('q must be 3 to 100 characters');
    expect((await check({ q: 'bol' })).errors).toHaveLength(0);
  });

  it('keeps limit between 1 and 100', async () => {
    expect((await check({ q: 'bolt', limit: '0' })).errors).not.toHaveLength(0);
    expect((await check({ q: 'bolt', limit: '101' })).errors).not.toHaveLength(0);
  });

  it('rejects a malformed set code', async () => {
    const { errors } = await check({ q: 'bolt', setCode: '2X2;drop' });
    expect(errors.map((e) => e.property)).toContain('setCode');
  });

  it('rejects unknown query parameters', async () => {
    const { errors } = await check({ q: 'bolt', sort: 'price' });
    expect(errors.length).toBeGreaterThan(0);
  });
});
