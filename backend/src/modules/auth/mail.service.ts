import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';

/**
 * Sends sign-up and password reset emails over SMTP (SMTP_URL, e.g. smtp://user:pass@host:587).
 * Without SMTP_URL, development and test print the email to the API log
 * instead, so sign-up works locally with no mail account.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | null;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    const url = config.get<string>('SMTP_URL');
    this.transport = url ? createTransport(url) : null;
    this.from = config.get<string>('MAIL_FROM') || 'Action Dragon <no-reply@actiondragon.local>';
  }

  sendSignupCode(to: string, code: string, minutes: number) {
    return this.send(
      to,
      `Your Action Dragon code: ${code}`,
      `Your Action Dragon sign-up code is ${code}.\n\nIt expires in ${minutes} minutes. If you did not ask for it, you can ignore this email.`,
    );
  }

  sendAlreadyRegistered(to: string) {
    return this.send(
      to,
      'You already have an Action Dragon account',
      'Someone asked to sign up with this email address, but it already has an Action Dragon account.\n\nSign in with your email and password instead. If that was not you, you can ignore this email.',
    );
  }

  sendPasswordResetCode(to: string, code: string, minutes: number) {
    return this.send(
      to,
      `Your Action Dragon password reset code: ${code}`,
      `Your Action Dragon password reset code is ${code}.\n\nIt expires in ${minutes} minutes. If you did not ask for it, you can ignore this email and your password stays the same.`,
    );
  }

  /** The address has no account, or an account that only signs in with Google. */
  sendNoPassword(to: string) {
    return this.send(
      to,
      'There is no Action Dragon password for this address',
      'Someone asked to reset the Action Dragon password for this email address, but it does not have one.\n\nIf you signed up with Google, use the Google button on the sign-in page. If you are new, create an account first. If you did not ask for this, you can ignore this email.',
    );
  }

  private async send(to: string, subject: string, text: string) {
    if (!this.transport) {
      if (this.config.get<string>('NODE_ENV') === 'production') {
        throw new ServiceUnavailableException('Email sending is not set up on this server');
      }
      this.logger.log(`[dev mail] to ${to}: ${subject}\n${text}`);
      return;
    }
    await this.transport.sendMail({ from: this.from, to, subject, text });
  }
}
