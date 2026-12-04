import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export class EmailDto {
  @Transform(trim)
  @IsEmail({}, { message: 'A valid email address is required' })
  @MaxLength(254)
  email: string;
}

/** POST /auth/signup/start */
export class SignupStartDto extends EmailDto {}

/** POST /auth/signup/complete */
export class SignupCompleteDto extends EmailDto {
  @Transform(trim)
  @Matches(/^\d{6}$/, { message: 'The code is 6 digits' })
  code: string;

  @Transform(trim)
  @IsString()
  @Length(1, 80, { message: 'Display name must be 1 to 80 characters' })
  displayName: string;

  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX, {
    message: `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`,
  })
  password: string;
}

/** POST /auth/google: the ID token from the Sign in with Google button. */
export class GoogleLoginDto {
  @IsString()
  @Length(20, 4096)
  credential: string;
}
