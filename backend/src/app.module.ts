import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { AdminProfileController } from './admin-profile.controller';

@Module({
  imports: [],
  controllers: [AppController, AdminProfileController],
  providers: [AppService, PrismaService, RedisService],
})
export class AppModule {}
