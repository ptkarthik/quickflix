import { Body, Controller, Get, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: Request) { return this.auth.me(req); }

  @Post('login')
  @HttpCode(200)
  login(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body('password') password: unknown) { return this.auth.login(req, res, password); }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) { return this.auth.logout(res); }
}
