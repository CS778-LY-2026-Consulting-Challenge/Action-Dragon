import { Equals, IsIn, IsInt, Min, IsUUID, ValidateIf } from 'class-validator';

const transitions = ['ACCEPTED', 'DECLINED', 'CANCELLED', 'COMPLETED'] as const;

export class UpdateTradeRequestDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(transitions)
  status?: (typeof transitions)[number];

  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  venueId?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  reviewRevision?: number;

  @ValidateIf((_, value) => value !== undefined)
  @Equals(true)
  noShow?: true;
}
