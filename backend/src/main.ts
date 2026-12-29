import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import * as dns from 'node:dns';
import { AuthService } from './auth/auth.service';
import { hostingProblems, publicUrl } from './auth/hosted';
import { trustThisComputer } from './certificates';

// Windows: some networks have a broken IPv6
dns.setDefaultResultOrder('ipv4first');
trustThisComputer();

async function bootstrap() {
  const missing = hostingProblems();
  if (missing.length) {
    console.error(`\nThe app is not safe to put online yet:\n${missing.map(m => `  - ${m}`).join('\n')}\n`);
    process.exit(1);
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // behind the web server: the visitor's own address, but only when a neighbour on the server says it
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.enableCors({ origin: publicUrl() || ['http://localhost:3001', 'http://127.0.0.1:3001'] });
  app.use(app.get(AuthService).gate);
  // the World ready-made refresh sends ~120 posts at once — more than Express's default 100 KB
  app.useBodyParser('json', { limit: '5mb' });
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
