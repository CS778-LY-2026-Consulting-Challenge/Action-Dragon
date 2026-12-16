import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class HistoryDto {
  @IsOptional() @IsIn(['true', 'false']) includeReadState?: string;
  @IsOptional() @IsIn(['true', 'false']) unreadOnly?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) before?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
