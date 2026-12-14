import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

export class UpdateLocationDto {
  // Send null to clear the area. Omit the field to leave it unchanged.
  @IsOptional()
  @IsUUID()
  areaId?: string | null;

  @IsOptional()
  @IsBoolean()
  locationOptIn?: boolean;
}
