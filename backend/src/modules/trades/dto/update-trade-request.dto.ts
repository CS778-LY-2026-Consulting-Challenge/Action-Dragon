import { IsIn, IsUUID, ValidateIf } from 'class-validator';

const transitions = ['ACCEPTED', 'DECLINED', 'CANCELLED', 'COMPLETED'] as const;

export class UpdateTradeRequestDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(transitions)
  status?: (typeof transitions)[number];

  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  venueId?: string;
}
