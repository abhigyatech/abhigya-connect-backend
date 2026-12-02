import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../core/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { SmsController } from './sms.controller';
import { SmsService } from './sms.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [SmsController],
  providers: [SmsService],
})
export class SmsModule {}
