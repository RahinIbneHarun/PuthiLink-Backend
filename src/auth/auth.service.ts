import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { UsersService } from 'src/users/users.service';
import { RegisterDto } from './dtos/register.dto';
import * as bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { LoginDto } from './dtos/login.dto';
import { UserStatus } from 'src/users/enums/user-status.enum';
import { ActivityLogsService } from 'src/activity-logs/activity-logs.service';
import { MailService } from 'src/mail/mail.service';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { EmailTokenDto, ResetPasswordDto } from './dtos/email-token.dto';

@Injectable()
export class AuthService 
{
    constructor(
        private readonly userService: UsersService,
        private readonly jwtService: JwtService,
        private readonly activityLogsService: ActivityLogsService,
        private readonly mailService: MailService,
        private readonly configService: ConfigService,
    ){} 

    async register(registerDto: RegisterDto){

        const existingUser = await this.userService.getByEmail(registerDto.email);

        if(existingUser){
            throw new ConflictException('Email already exists');
        }

        // Hash the password
        const hashedPassword = await bcrypt.hash( registerDto.password, 10, );

        const created = await this.userService.create({
          ...registerDto,
          passwordHash: hashedPassword,
        });
        const user = created.data;

        await this.activityLogsService.createSafely({
          userId: user.id,
          action: 'USER_REGISTERED',
          entityType: 'User',
          entityId: user.id,
          details: {
            email: user.email,
          },
        });

        const welcomeEmailSent = await this.mailService.sendWelcome(user.email, user.firstName);
        let verificationEmailSent = false;
        if (!user.emailVerifiedAt) {
          const token = randomBytes(32).toString('hex');
          const url = `${this.frontendUrl()}/verify-email?token=${encodeURIComponent(token)}`;
          verificationEmailSent = await this.mailService.sendVerification(user.email, user.firstName, url);
          if (verificationEmailSent) {
            user.emailVerificationTokenHash = this.hashToken(token);
            user.emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
            await this.userService.save(user);
          }
        }

        return {
          message: 'Registration successful',
          data: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
          },
          welcomeEmailSent,
          verificationEmailSent,
        };
    }

    async verifyEmail(dto: EmailTokenDto) {
      const user = await this.userService.getByEmailVerificationTokenHash(this.hashToken(dto.token));
      if (!user || !user.emailVerificationExpiresAt || user.emailVerificationExpiresAt.getTime() < Date.now()) {
        throw new BadRequestException('Verification link is invalid or expired');
      }
      user.emailVerifiedAt = new Date();
      user.emailVerificationTokenHash = null;
      user.emailVerificationExpiresAt = null;
      await this.userService.save(user);
      return { message: 'Email verified successfully' };
    }

    async requestPasswordReset(email: string) {
      const user = await this.userService.getByEmail(email);
      if (user) {
        const token = randomBytes(32).toString('hex');
        const url = `${this.frontendUrl()}/reset-password?token=${encodeURIComponent(token)}`;
        const sent = await this.mailService.sendPasswordReset(user.email, user.firstName, url);
        if (sent) {
          user.passwordResetTokenHash = this.hashToken(token);
          user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
          await this.userService.save(user);
        }
      }
      return { message: 'If the account exists, a password reset email has been sent' };
    }

    async resetPassword(dto: ResetPasswordDto) {
      const user = await this.userService.getByPasswordResetTokenHash(this.hashToken(dto.token));
      if (!user || !user.passwordResetExpiresAt || user.passwordResetExpiresAt.getTime() < Date.now()) {
        throw new BadRequestException('Password reset link is invalid or expired');
      }
      user.passwordHash = await bcrypt.hash(dto.password, 10);
      user.passwordResetTokenHash = null;
      user.passwordResetExpiresAt = null;
      await this.userService.save(user);
      return { message: 'Password reset successfully' };
    }

    private hashToken(token: string) {
      return createHash('sha256').update(token).digest('hex');
    }

    private frontendUrl() {
      return (this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
    }


    async login(loginDto: LoginDto) {
      
      const user = await this.userService.getByEmail(
        loginDto.email,
      );
      //console.log(user);

      if (!user) {
        throw new UnauthorizedException('Invalid email');
      }

      const isPasswordMatched = await bcrypt.compare(
        loginDto.password,
        user.passwordHash,
      );

      if (!isPasswordMatched) {
        throw new UnauthorizedException('Invalid password');
      }

      // Check account status
      if (user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('Your account is not active');
      }

      // Create JWT payload
      const payload = {
        sub: user.id,
        email: user.email,
        role: user.role,
      };

      // Generate JWT token
      const accessToken = await this.jwtService.signAsync(payload);


    await this.activityLogsService.createSafely({
      userId: user.id,
      action: 'USER_LOGGED_IN',
      entityType: 'User',
      entityId: user.id,
      details: {
        email: user.email,
      },
    });

      // Return safe user information and token
      return {
        message: 'Login successful',
        access_token: accessToken,
      };
    }



}
