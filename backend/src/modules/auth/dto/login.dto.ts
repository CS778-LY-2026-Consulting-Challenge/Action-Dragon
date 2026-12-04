import { IsString, Length } from 'class-validator';
import { EmailDto, PASSWORD_MAX } from './auth.dto';

/** POST /auth/login: email and password. */
export class LoginDto extends EmailDto {
  @IsString()
  @Length(1, PASSWORD_MAX, { message: 'Password is required' })
  password: string;
}
