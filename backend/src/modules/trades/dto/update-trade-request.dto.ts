import { IsIn } from 'class-validator';

const transitions = ['ACCEPTED', 'DECLINED', 'CANCELLED'] as const;

export class UpdateTradeRequestDto {
  @IsIn(transitions)
  status!: (typeof transitions)[number];
}
