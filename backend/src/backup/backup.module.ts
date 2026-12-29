import { Controller, Get, HttpCode, Module, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import * as fs from 'node:fs';
import { BackupService } from './backup.service';

@Controller('backup')
export class BackupController {
  constructor(private readonly backup: BackupService) {}

  @Get()
  state() { return this.backup.state(); }

  @Post()
  @HttpCode(200)
  make() { return this.backup.make(); }

  /** GET /backup/all.zip — posts, own sounds, cuts, signature title and characters in one file */
  @Get('all.zip')
  async all(@Res() res: Response) {
    const z = await this.backup.whole();
    res.download(z.path, z.name, { dotfiles: 'allow' }, () => fs.rm(z.path, { force: true }, () => undefined));
  }

  @Get('file/:name')
  file(@Param('name') name: string, @Res() res: Response) { res.download(this.backup.file(name), name, { dotfiles: 'allow' }); }
}

@Module({ controllers: [BackupController], providers: [BackupService] })
export class BackupModule {}
