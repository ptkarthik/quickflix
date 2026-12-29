import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as https from 'node:https';
import * as path from 'node:path';
import { HandoffService } from './handoff.service';
import { isHosted } from '../auth/hosted';
import { ownCert } from './own-cert';

/** The phone's camera page over https (phones only open the camera there). Serves nothing but the phone pages. */
@Injectable()
export class CameraServer implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CameraServer.name);
  private server: https.Server | null = null;
  /** null = it couldn't start: the phone page then only offers its own camera app */
  port: number | null = null;
  constructor(private readonly host: HttpAdapterHost, private readonly handoff: HandoffService) {}

  onApplicationBootstrap() {
    // a server has a real https address: the camera opens there
    if (isHosted()) return;
    const app = this.host?.httpAdapter?.getInstance?.() as ((q: IncomingMessage, s: ServerResponse) => void) | undefined;
    if (typeof app !== 'function') return;
    try {
      const ips = this.handoff.lanHosts().map(h => new URL(h).hostname).filter(h => /^\d+(\.\d+){3}$/.test(h));
      const server = https.createServer(ownCert(path.join(process.cwd(), 'data', 'phone-camera'), ips), (q, s) => {
        if (/^\/phone-inbox\/[\w-]{20,40}\//.test(q.url || '')) return app(q, s);
        s.writeHead(404); s.end();
      });
      // a long video over slow Wi-Fi
      server.requestTimeout = 0;
      const tries = [3443, 3444, 3445];
      const listen = () => server.listen(tries.shift());
      server.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EADDRINUSE' && tries.length) listen(); else { this.port = null; this.logger.warn(`[Phone] live camera page not available: ${e.message}`); } });
      server.on('listening', () => { this.port = (server.address() as { port: number }).port; });
      this.server = server;
      listen();
    } catch (e) { this.logger.warn(`[Phone] live camera page not available: ${(e as Error).message}`); }
  }
  onApplicationShutdown() { this.server?.closeAllConnections(); this.server?.close(); }
}
