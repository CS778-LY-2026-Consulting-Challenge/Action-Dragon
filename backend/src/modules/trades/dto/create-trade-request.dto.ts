import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsObject,
  IsUUID,
  Max,
  Matches,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_COPIES } from '@/modules/items/dto/create-item.dto';

export class RequestedLotDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @Matches(/^[a-f0-9]{64}$/)
  reviewKey?: string;

  @IsUUID()
  itemId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_COPIES)
  quantity: number;
}

export class CreateTradeRequestDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @IsUUID()
  itemId?: string;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => RequestedLotDto)
  items?: RequestedLotDto[];
}
