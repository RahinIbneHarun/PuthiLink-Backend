import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dtos/register.dto';
import { LoginDto } from './dtos/login.dto';
import type { Response } from 'express';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() registerDto: RegisterDto) 
  {
    return this.authService.register(registerDto);
  }

  @Post('login')
  async login(
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) res: any
  ) {
    const result = await this.authService.login(loginDto);
    res.cookie('access_token', result.access_token, {
      httpOnly: true,
      secure: false,
      sameSite: 'none',
      maxAge: 60 * 60 * 1000,
      path: '/',
    });
    return {
      message: 'Login successful',
      status: true,
    };
  }

   // Logout
  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('access_token', {
      httpOnly: true,
      secure: false,//process.env.NODE_ENV === 'production',
      sameSite: 'none',
    });

    return {
      message: 'Logout successful',
      status: true,
    };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getMe(@Req() req: any) {
    return req.user ;
  }

  @Get('test-cookie')
  testCookie(@Req() req: any) {
    return {
      cookieHeaderExists: Boolean(req.headers.cookie),
      cookiesParsed: req.cookies !== undefined,
      accessTokenExists: Boolean(req.cookies?.access_token),
      cookieNames: Object.keys(req.cookies ?? {}),
    };
  }
}
