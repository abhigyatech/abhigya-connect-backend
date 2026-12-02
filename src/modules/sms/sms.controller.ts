import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SmsService } from './sms.service';

@Controller('sms')
@UseGuards(JwtAuthGuard)
export class SmsController {
  constructor(private readonly smsService: SmsService) {}

  @Get('integration')
  async getIntegration(@CurrentUser() user: { id?: string; sub?: string }) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.getIntegration(userId);
  }

  @Post('integration')
  async upsertIntegration(
    @CurrentUser() user: { id?: string; sub?: string },
    @Body()
    body: {
      apiKey?: string;
      usePlatformKey?: boolean;
      dltEntityId?: string;
      defaultRoute?: string;
    },
  ) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.upsertIntegration(userId, body);
  }

  @Delete('integration')
  async disconnectIntegration(
    @CurrentUser() user: { id?: string; sub?: string },
  ) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.disconnectIntegration(userId);
  }

  @Get('wallet')
  async getWalletBalance(@CurrentUser() user: { id?: string; sub?: string }) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.getWalletBalance(userId);
  }

  @Get('sender-ids')
  async getSenderIds(@CurrentUser() user: { id?: string; sub?: string }) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.getSenderIds(userId);
  }

  @Post('sender-ids')
  async createSenderId(
    @CurrentUser() user: { id?: string; sub?: string },
    @Body()
    body: {
      senderId: string;
      entityId: string;
      route?: string;
      purpose?: string;
    },
  ) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.createSenderId(userId, body);
  }

  @Patch('sender-ids/:id/default')
  async setDefaultSenderId(
    @CurrentUser() user: { id?: string; sub?: string },
    @Param('id') id: string,
  ) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.setDefaultSenderId(userId, id);
  }

  @Delete('sender-ids/:id')
  async deleteSenderId(
    @CurrentUser() user: { id?: string; sub?: string },
    @Param('id') id: string,
  ) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.deleteSenderId(userId, id);
  }

  @Get('templates')
  async getTemplates(@CurrentUser() user: { id?: string; sub?: string }) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.getTemplates(userId);
  }

  @Post('templates')
  async createTemplate(
    @CurrentUser() user: { id?: string; sub?: string },
    @Body()
    body: {
      name: string;
      senderId: string;
      dltTemplateId: string;
      category?: string;
      content: string;
    },
  ) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.createTemplate(userId, body);
  }

  @Delete('templates/:id')
  async deleteTemplate(
    @CurrentUser() user: { id?: string; sub?: string },
    @Param('id') id: string,
  ) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.deleteTemplate(userId, id);
  }

  @Get('campaigns')
  async getCampaignLogs(@CurrentUser() user: { id?: string; sub?: string }) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.getCampaignLogs(userId);
  }

  @Post('campaigns/send')
  async sendSms(
    @CurrentUser() user: { id?: string; sub?: string },
    @Body()
    body: {
      senderId: string;
      route?: string;
      templateId?: string;
      message?: string;
      variables?: string[];
      numbers: string;
    },
  ) {
    const userId = user?.id || user?.sub || '';
    return this.smsService.sendSms(userId, body);
  }
}
