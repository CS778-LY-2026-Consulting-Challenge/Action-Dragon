import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateWishlistItemDto } from './create-wishlist-item.dto';

const check = (body: Record<string, unknown>) =>
  validate(plainToInstance(CreateWishlistItemDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

const ID = '4457ed35-7c10-48c8-9776-456485fdf070';

describe('CreateWishlistItemDto', () => {
  it('accepts any printing', async () => {
    expect(await check({ oracleId: ID, quantity: 2 })).toHaveLength(0);
  });

  it('accepts a specific printing', async () => {
    expect(await check({ cardId: ID })).toHaveLength(0);
  });

  it('needs oracleId or cardId', async () => {
    expect((await check({ quantity: 1 })).length).toBeGreaterThan(0);
  });

  it('keeps quantity between 1 and 99', async () => {
    expect((await check({ oracleId: ID, quantity: 0 })).length).toBeGreaterThan(0);
    expect((await check({ oracleId: ID, quantity: 100 })).length).toBeGreaterThan(0);
  });

  it('rejects fields the API does not accept, such as userId', async () => {
    expect((await check({ oracleId: ID, userId: ID })).length).toBeGreaterThan(0);
  });
});
