import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';

import { HealthController } from '@/health/health.controller';
import { JwtAuthGuard } from '@/common/guards/jwt.guard';
import { AuthModule } from '@/modules/auth/auth.module';

/**
 * Root module.
 *
 * To add a feature, create src/modules/<name>/ and add its module to
 * `imports` below. That is the only file you have to touch outside your
 * own folder.
 */
@Module({
  controllers: [HealthController],

  imports: [
    // Loads .env (or .env.production) and makes ConfigService available everywhere
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'production' ? '.env.production' : '.env',
    }),

    AuthModule,
    // TODO add feature modules here: cards, collection, wishlist, matching, trade, chat
    // TODO add the database module here once it exists
  ],

  providers: [
    // Runs on every request. Routes are open unless marked with @Auth().
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
