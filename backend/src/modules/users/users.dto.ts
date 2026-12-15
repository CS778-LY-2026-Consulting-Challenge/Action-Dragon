import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class UpdateDisplayNameDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 80, { message: 'Display name must be 1 to 80 characters' })
  displayName: string;
}

export class UpdateLocationDto {
  // Send null to clear the area. Omit the field to leave it unchanged.
  @IsOptional()
  @IsUUID()
  areaId?: string | null;

  @IsOptional()
  @IsBoolean()
  locationOptIn?: boolean;
}
