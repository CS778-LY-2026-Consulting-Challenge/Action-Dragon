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
  ValidateIf,
} from 'class-validator';

import { MAX_COPIES } from './create-item.dto';

const Present = () => ValidateIf((_, value) => value !== undefined);

/**
 * Body for PATCH /api/items/:id. Every field is optional — send only what
 * changes. Fields left out keep their stored value.
 * `cardId` is editable on purpose: the add-card form only requires a name,
 * so a row can be saved before anyone knows which printing it is. The
 * "Add printing details" link on the collection list sends the real printing
 * here together with printingConfirmed: true.
 *
 * PATCH /api/items/:id 的请求体。每个字段都是可选的 —— 只传要改的，
 * 没传的保持原值。
 * `cardId` 可以改是故意的：添加界面只要求填卡名，所以一张卡可以在还不知道
 * 是哪个印次时就先存下来。收藏列表上那个「Add printing details」就是把真正
 * 的印次连同 printingConfirmed: true 一起发到这里。
 */

export class UpdateItemDto {
  @Present()
  @IsUUID()
  cardId?: string;

  @Present()
  @IsInt()
  @Min(1)
  @Max(MAX_COPIES)
  quantity?: number;

  @Present()
  @IsInt()
  @Min(0)
  @Max(MAX_COPIES)
  tradeQuantity?: number;

  @Present()
  @IsEnum(Condition)
  condition?: Condition;

  // Which version this copy is , not which version exist
  @Present()
  @IsEnum(Finish)
  finish?: Finish;

  // Matches items.language, VarChar(16) in schema.prisma
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string | null;

  // True once the player has picked the exact printing, not just a card name
  @Present()
  @IsBoolean()
  printingConfirmed?: boolean;

  // Cards in a deck never appear in anyone else's nearby search
  @Present()
  @IsBoolean()
  inDeck?: boolean;

  // What the player paid for ONE copy.
  // MUST be sent together with `currency`
  @IsOptional()
  @IsNumberString()
  purchasePrice?: string | null;

  // Which currency `purchasePrice` is in, e.g. "NZD", "USD", "JPY".
  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string | null;
}
