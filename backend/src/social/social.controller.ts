import { Controller, Get, Post, Body } from '@nestjs/common';
import { SocialService } from './social.service';

@Controller()
export class SocialController {
  constructor(private readonly socialService: SocialService) {}

  // Social Account Endpoints
  @Get('social/accounts')
  getAccounts() {
    return this.socialService.getAccounts();
  }

  @Post('social/mock-connect')
  mockConnect(@Body() body: { platform: string; accountName: string }) {
    return this.socialService.mockConnect(body.platform, body.accountName);
  }
}
