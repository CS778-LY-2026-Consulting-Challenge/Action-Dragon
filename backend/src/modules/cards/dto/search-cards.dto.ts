import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * Query string for GET /api/cards/search.
 *
 * Matches the contract in docs/api-contract.md: q, setCode?, cursor?, limit?
 */
export class SearchCardsDto {
  /** Part of the card name, case-insensitive. */
  @Transform(trim)
  @IsString()
  @Length(1, 100, { message: 'q must be 1 to 100 characters' })
  q: string;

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
