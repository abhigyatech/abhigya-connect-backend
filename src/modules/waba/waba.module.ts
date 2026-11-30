import { Module } from '@nestjs/common';
import { WabaService } from './waba.service';
import { WabaResolver } from './waba.resolver';
import { WabaController } from './waba.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
    imports: [AuthModule],
    controllers: [WabaController],
    providers: [WabaResolver, WabaService],
    exports: [WabaService],
})
export class WabaModule { }
