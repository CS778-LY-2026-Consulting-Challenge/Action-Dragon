import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';

export const DISPLAY_NAME_MAX = 80;

export class UpdateDisplayNameDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  displayName!: string;
}
