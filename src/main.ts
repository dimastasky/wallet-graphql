import 'dotenv/config';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const key = process.env.WALLET_API_KEY;
  if (!key && process.env.WALLET_LOCAL_DEMO !== 'true') {
    throw new Error('WALLET_API_KEY is required outside the local demo.');
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.disable('x-powered-by');
  app.enableShutdownHooks();
  const replica = randomUUID();
  const expected = key && Buffer.from(`Bearer ${key}`);
  app.use(
    '/graphql',
    (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      res.setHeader('X-Wallet-Replica', replica);
      res.setHeader('Cache-Control', 'no-store');
      if (expected) {
        const provided = Buffer.from(req.headers.authorization ?? '');
        if (
          provided.length !== expected.length ||
          !timingSafeEqual(expected, provided)
        ) {
          res.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end();
          return;
        }
      }
      next();
    },
  );

  await app.listen(Number(process.env.PORT ?? 3000));
  Logger.log(`Listening on ${await app.getUrl()}`, 'Wallet');
}

await bootstrap();
