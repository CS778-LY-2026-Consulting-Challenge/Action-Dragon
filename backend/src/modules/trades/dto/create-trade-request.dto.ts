import { IsUUID } from 'class-validator';

export class CreateTradeRequestDto {
  @IsUUID()
  itemId: string;
}
