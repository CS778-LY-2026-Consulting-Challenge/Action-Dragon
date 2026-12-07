import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * Query string for GET /api/cards/search (see docs/api-contract.md).
 * Send q (name search), oracleId (every printing of one card), or both.
 */
export class SearchCardsDto {
  /** Part of the card name, case-insensitive. Required unless oracleId is sent. */
  @ValidateIf((dto: SearchCardsDto) => dto.oracleId === undefined || dto.q !== undefined)
  @Transform(trim)
  @IsString()
  @Length(1, 100, { message: 'q must be 1 to 100 characters' })
  q?: string;

  /** Only printings of this card, newest release first. Used by Card details. */
  @IsOptional()
  @IsUUID('all', { message: 'oracleId must be a UUID' })
  oracleId?: string;

  /** Optional set code filter, e.g. 2X2 or 2x2 (case-insensitive). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^[A-Za-z0-9]{2,8}$/, { message: 'setCode must be 2 to 8 letters or digits' })
  setCode?: string;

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
}
