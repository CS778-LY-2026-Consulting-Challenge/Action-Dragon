import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

export class SendMessageDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.replace(/^[\s\p{White_Space}]+|[\s\p{White_Space}]+$/gu, '')
      : value,
  )
  @IsString()
  // eslint-disable-next-line no-control-regex -- PostgreSQL text cannot store a NUL character.
  @Matches(/^[^\u0000\uD800-\uDFFF]{1,2000}$/u, {
    message: 'content must contain 1 to 2000 Unicode characters valid in PostgreSQL text',
  })
  content: string;
}
