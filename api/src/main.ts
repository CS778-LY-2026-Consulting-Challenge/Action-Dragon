import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule);
// Deployment can supply PORT; local development defaults to port 3000.
await app.listen(process.env.PORT ?? 3000);
