import { IsEnum } from 'class-validator';
import { ReportReason } from '@prisma/client';

export class ReportPlayerDto {
  @IsEnum(ReportReason)
  reason: ReportReason;
}
