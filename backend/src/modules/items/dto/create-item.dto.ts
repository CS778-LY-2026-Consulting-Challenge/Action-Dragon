import { Condition, Finish } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
  Max,
} from 'class-validator';

//  One player cannot own more than this many copies of one printing
export const MAX_COPIES = 9999;

// IsBoolean, IsEnum, IsInt, IsNumberString, IsOptional, IsString, IsUUID, Length, MaxLength, Min
export class CreateItemDto {
  @IsUUID()
  cardId!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_COPIES)
  quantity!: number;

  //Omitted by the app: the service falls back to the caller's active collection.
  @IsOptional()
  @IsUUID()
  collectionId?: string;

  //How many copies other players may ask for. Must not exceed quantity
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_COPIES)
  tradeQuantity?: number;

  // NM / LP / MP / HP / DMG, or UNKNOWN for the "Not sure" chip.
  @IsOptional()
  @IsEnum(Condition)
  condition?: Condition;

  // Which version this copy is , not which version exist
  @IsOptional()
  @IsEnum(Finish)
  finish?: Finish;

  // Matches items.language, VarChar(16) in schema.prisma
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string;

  // True once the player has picked the exact printing, not just a card name
  @IsOptional()
  @IsBoolean()
  printingConfirmed?: boolean;

  // Cards in a deck never appear in anyone else's nearby search
  @IsOptional()
  @IsBoolean()
  inDeck?: boolean;

  // What the player paid for ONE copy.
  // MUST be sent together with `currency`
  @IsOptional()
  @IsNumberString()
  purchasePrice?: string;

  // Which currency `purchasePrice` is in, e.g. "NZD", "USD", "JPY".
  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;
}
