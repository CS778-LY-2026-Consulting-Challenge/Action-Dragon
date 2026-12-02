import { IsInt, IsOptional, IsUUID, Max, Min, ValidateIf } from 'class-validator';

export const MAX_WANTED = 99;

/**
 * Body for POST /api/wishlist. Send exactly one of:
 *   { oracleId, quantity? }  any printing of the card
 *   { cardId, quantity? }    one specific printing (oracleId is derived from it)
 */
export class CreateWishlistItemDto {
  @ValidateIf((dto: CreateWishlistItemDto) => dto.cardId === undefined)
  @IsUUID('all', { message: 'Send oracleId (any printing) or cardId (specific printing)' })
  oracleId?: string;

  @ValidateIf((dto: CreateWishlistItemDto) => dto.oracleId === undefined)
  @IsUUID('all', { message: 'Send oracleId (any printing) or cardId (specific printing)' })
  cardId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_WANTED)
  quantity?: number;
}
