import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Logger, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';

import { AppModule } from './app.module';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  const port = config.get<number>('PORT') || 3000;
  const frontendUrl = config.get<string>('FRONTEND_URL') || 'http://localhost:5173';

  // Every route lives under /api
  app.setGlobalPrefix('api');

  // The frontend sends the auth cookie, so credentials must be allowed
  // and the origin cannot be '*'.
  app.enableCors({
    origin: frontendUrl,
    credentials: true,
  });

  app.use(cookieParser());

  // Wraps every success response as { data, message }.
  // The frontend's request.ts unwraps it, so controllers just return the data.
  app.useGlobalInterceptors(new ResponseInterceptor());

  // Validates request bodies against the DTO classes.
  // forbidNonWhitelisted: a field the DTO does not declare is rejected,
  // which stops clients writing columns we did not intend to expose.
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.enableShutdownHooks();
  await app.listen(port);

  Logger.log(`API ready on http://localhost:${port}/api`, 'Bootstrap');
}

bootstrap();
