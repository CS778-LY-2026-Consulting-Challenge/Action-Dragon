import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsUUID,
} from 'class-validator';

//The most rows one bulk request may change, the same as the largest list page.
//一次批量最多改多少行，和列表一页的上限一样。
export const MAX_BUIK = 100;

/**
 * Body for PATCH /api/items. forTrade true offers every copy of each row
 * (tradeQuantity = quantity); false offers none (tradeQuantity = 0).
 * PATCH /api/items 的请求体。
 * forTrade 为 true：每一行的所有张数都可换
 * （tradeQuantity = quantity）；false：一张都不换（tradeQuantity = 0）。
 */
export class BulkTradeDto {
  @IsArray()
  @ArrayMaxSize(MAX_BUIK)
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  ids!: string[];

  @IsBoolean()
  forTrade!: boolean;
}
