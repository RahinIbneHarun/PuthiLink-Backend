import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter?: nodemailer.Transporter;
  private readonly from?: string;

  constructor(config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    const user = config.get<string>('SMTP_USER');
    const pass = config.get<string>('SMTP_PASSWORD');
    this.from = config.get<string>('MAIL_FROM') ?? user;

    if (host && user && pass && this.from) {
      const port = Number(config.get<string>('SMTP_PORT') ?? 587);
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: config.get<string>('SMTP_SECURE') === 'true' || port === 465,
        auth: { user, pass },
      });
    } else {
      this.logger.warn('SMTP is not configured; outgoing emails will be skipped.');
    }
  }

  async sendWelcome(to: string, firstName: string): Promise<boolean> {
    return this.send({
      to,
      subject: 'Welcome to PuthiLink',
      text: `Hi ${firstName},\n\nWelcome to PuthiLink. Your account has been created.`,
      html: `<p>Hi ${this.escapeHtml(firstName)},</p><p>Welcome to PuthiLink. Your account has been created.</p>`,
    });
  }

  async sendVerification(to: string, firstName: string, url: string): Promise<boolean> {
    return this.send({
      to,
      subject: 'Verify your PuthiLink email',
      text: `Hi ${firstName},\n\nVerify your email using this link (valid for 24 hours):\n${url}`,
      html: `<p>Hi ${this.escapeHtml(firstName)},</p><p><a href="${this.escapeHtml(url)}">Verify your email</a>. This link expires in 24 hours.</p>`,
    });
  }

  async sendPasswordReset(to: string, firstName: string, url: string): Promise<boolean> {
    return this.send({
      to,
      subject: 'Reset your PuthiLink password',
      text: `Hi ${firstName},\n\nReset your password using this link (valid for 1 hour):\n${url}\n\nIf you did not request this, ignore this email.`,
      html: `<p>Hi ${this.escapeHtml(firstName)},</p><p><a href="${this.escapeHtml(url)}">Reset your password</a>. This link expires in 1 hour. If you did not request this, ignore this email.</p>`,
    });
  }

  private async send(message: { to: string; subject: string; text: string; html: string }): Promise<boolean> {
    if (!this.transporter || !this.from) return false;
    try {
      await this.transporter.sendMail({ from: this.from, ...message });
      return true;
    } catch (error) {
      this.logger.error(`Email delivery failed: ${error instanceof Error ? error.message : 'unknown SMTP error'}`);
      return false;
    }
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]!);
  }
}
