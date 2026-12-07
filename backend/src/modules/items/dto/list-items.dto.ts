import { Condition, Finish } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Default page size, matching the wishlist. */
/** 默认每页条数，和心愿单保持一致。 */
export const DEFAULT_LIMIT = 50;

/**
 * Query for GET /api/items. The four filters are the chips on the collection
 * screen: Tradeable only, Set, Finish, Condition.
 * GET /api/items 的查询参数。四个筛选就是收藏界面上那四个 chip：Tradeable only、Set、Finish、Condition。
 */
export class ListItemsDto {
  /** Opaque value from the previous page's nextCursor. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  /** Page size: default 50, maximum 100. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  // Part of a card name, any case. Spaces around it are ignored.
  // 卡名里的任意一段，不分大小写。前后的空格会被去掉。
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  /**
   * A query string carries "true" as text, and Boolean("false") is true, so
   * the value has to be compared rather than cast.
   * 查询字符串里传过来的是文本 "true"，而 Boolean("false") 的结果是 true，
   * 所以只能比较，不能强制转换。
   */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  tradeableOnly?: boolean;

  /** Set code filter, e.g. 2X2 or 2x2 (case-insensitive). */
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{2,8}$/, { message: 'setCode must be 2 to 8 letters or digits' })
  setCode?: string;

  @IsOptional()
  @IsEnum(Finish)
  finish?: Finish;

  @IsOptional()
  @IsEnum(Condition)
  condition?: Condition;
}
