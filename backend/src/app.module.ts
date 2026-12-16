import { ReviewsModule } from './modules/reviews/reviews.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';

import { HealthController } from '@/health/health.controller';
import { JwtAuthGuard } from '@/common/guards/jwt.guard';
import { PrismaModule } from '@/prisma/prisma.module';
import { AreasModule } from '@/modules/areas/areas.module';
import { CardsModule } from '@/modules/cards/cards.module';
import { CollectionsModule } from '@/modules/collections/collections.module';
import { DashboardModule } from '@/modules/dashboard/dashboard.module';
import { ImportModule } from '@/modules/import/import.module';
import { ItemsModule } from '@/modules/items/items.module';
import { MatchingModule } from '@/modules/matching/matching.module';
import { MessagesModule } from '@/modules/messages/messages.module';
import { TradesModule } from '@/modules/trades/trades.module';
import { UsersModule } from '@/modules/users/users.module';
import { VenuesModule } from '@/modules/venues/venues.module';
import { WishlistModule } from '@/modules/wishlist/wishlist.module';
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
    PrismaModule,
    AreasModule,
    CardsModule,
    CollectionsModule,
    DashboardModule,
    ImportModule,
    ItemsModule,
    MatchingModule,
    MessagesModule,
    NotificationsModule,
    ReviewsModule,
    TradesModule,
    UsersModule,
    VenuesModule,
    WishlistModule,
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
