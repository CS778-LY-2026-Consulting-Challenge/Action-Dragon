import type { CollectionItem, Page } from '../types/api';
import { request } from './client';

// The condition and finish values the API accepts.
// 后端接受的品相和工艺取值，直接取自 CollectionItem，不重复定义。
export type Condition = CollectionItem['condition'];
export type Finish = CollectionItem['finish'];

//  Body for POST /api/items.
export interface NewCollectionItem {
  cardId: string;
  quantity: number;
  tradeQuantity: number;
  condition: Condition;
  finish: Finish;
  language: string;
  printingConfirmed: boolean;
}

/**POST /api/items. Adding a printing you already hold, in the same finish,
 * condition and language, adds to that row; the reply is the row either way.
 * POST/api/items。同一印次、同样的工艺、品相、语言再加一次，会累加到原来那一行；
 * 不管新建还是累加，返回的都是那一行。
 */

export function addToCollection(item: NewCollectionItem) {
  return request<CollectionItem>('/items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  });
}

/**
 * GET /api/items, newest first, one page at a time. Pass the nextCursor from the previous page to get the next one.
 * GET /api/items，最新的排前面，一次一页。把上一页的 nextCursor 传进来,就能拿到下一页。
 */

export function listCollection(cursor: string | null, signal?: AbortSignal) {
  const query = cursor ? '?' + new URLSearchParams({ cursor }) : '';
  return request<Page<CollectionItem>>('/items' + query, { signal });
}
