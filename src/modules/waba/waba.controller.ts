import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Body,
    Query,
    Param,
    UseGuards,
} from '@nestjs/common';
import { WabaService } from './waba.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('waba')
@UseGuards(JwtAuthGuard)
export class WabaController {
    constructor(private readonly wabaService: WabaService) {}

    @Get('integrations')
    async getIntegrations(@CurrentUser() user: { id?: string; sub?: string }) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.getAllByUser(userId);
    }

    @Get('integrations/:integrationId/details')
    async getAccountDetails(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.getAccountDetails(userId, integrationId);
    }

    @Get('integrations/:integrationId/available-accounts')
    async getAvailableWabaAccounts(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.getAvailableWabaAccounts(userId, integrationId);
    }

    @Get('phone-numbers')
    async getPhoneNumbers(
        @CurrentUser() user: { id?: string; sub?: string },
        @Query('integrationId') integrationId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.getPhoneNumbers(userId, integrationId);
    }

    @Post('phone-numbers/:integrationId/:phoneNumberId/register')
    async registerPhoneNumber(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Param('phoneNumberId') phoneNumberId: string,
        @Body() body: { pin: string },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.registerPhoneNumber(
            userId,
            integrationId,
            phoneNumberId,
            body.pin,
        );
    }

    @Post('phone-numbers/:integrationId/:phoneNumberId/deregister')
    async deregisterPhoneNumber(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Param('phoneNumberId') phoneNumberId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.deregisterPhoneNumber(
            userId,
            integrationId,
            phoneNumberId,
        );
    }

    @Post('phone-numbers/:integrationId/:phoneNumberId/request-code')
    async requestPhoneVerificationCode(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Param('phoneNumberId') phoneNumberId: string,
        @Body() body: { codeMethod: 'SMS' | 'VOICE'; language?: string },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.requestPhoneVerificationCode(
            userId,
            integrationId,
            phoneNumberId,
            body,
        );
    }

    @Post('phone-numbers/:integrationId/:phoneNumberId/verify-code')
    async verifyPhoneCode(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Param('phoneNumberId') phoneNumberId: string,
        @Body() body: { code: string },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.verifyPhoneCode(
            userId,
            integrationId,
            phoneNumberId,
            body.code,
        );
    }

    @Post('phone-numbers/:integrationId/:phoneNumberId/pin')
    async setTwoStepPin(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Param('phoneNumberId') phoneNumberId: string,
        @Body() body: { pin: string },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.setTwoStepPin(
            userId,
            integrationId,
            phoneNumberId,
            body.pin,
        );
    }

    @Patch('integrations/:integrationId/profile')
    async updateBusinessProfile(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Body()
        body: {
            about?: string;
            address?: string;
            description?: string;
            email?: string;
            vertical?: string;
            websites?: string[];
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.updateBusinessProfile(userId, integrationId, body);
    }

    @Patch('integrations/:integrationId/link')
    async switchWabaLink(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Body()
        body: {
            wabaId: string;
            phoneNumberId?: string;
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.switchWabaLink(userId, integrationId, body);
    }

    @Get('templates')
    async getTemplates(
        @CurrentUser() user: { id?: string; sub?: string },
        @Query('integrationId') integrationId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.getTemplates(userId, integrationId);
    }

    @Post('templates')
    async createTemplate(
        @CurrentUser() user: { id?: string; sub?: string },
        @Body()
        body: {
            integrationId: string;
            name: string;
            category: string;
            language: string;
            components: any[];
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.createTemplate(userId, body.integrationId, {
            name: body.name,
            category: body.category,
            language: body.language,
            components: body.components,
        });
    }

    @Post('templates/:integrationId/test')
    async sendTestTemplate(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Body()
        body: {
            to: string;
            templateName: string;
            language: string;
            components?: any[];
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.sendTestTemplate(userId, integrationId, body);
    }

    @Patch('templates/:integrationId/:templateId')
    async updateTemplate(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Param('templateId') templateId: string,
        @Body()
        body: {
            category?: string;
            components: any[];
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.updateTemplate(userId, integrationId, templateId, {
            category: body.category,
            components: body.components,
        });
    }

    @Delete('templates/:integrationId/:templateName')
    async deleteTemplate(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('integrationId') integrationId: string,
        @Param('templateName') templateName: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.deleteTemplate(userId, integrationId, templateName);
    }

    @Get('chat/conversations')
    async getConversations(
        @CurrentUser() user: { id?: string; sub?: string },
        @Query('integrationId') integrationId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.getConversations(userId, integrationId);
    }

    @Post('chat/conversations')
    async createConversation(
        @CurrentUser() user: { id?: string; sub?: string },
        @Body()
        body: {
            integrationId: string;
            contactName?: string;
            contactPhone: string;
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.createOrOpenConversation(userId, body);
    }

    @Patch('chat/conversations/:conversationId')
    async updateConversation(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('conversationId') conversationId: string,
        @Body()
        body: {
            status?: string;
            tags?: string[];
            notes?: string;
            assignedTo?: string;
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.updateConversationMeta(userId, conversationId, body);
    }

    @Post('chat/conversations/:conversationId/read')
    async markRead(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('conversationId') conversationId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.markConversationRead(userId, conversationId);
    }

    @Post('chat/conversations/:conversationId/send-text')
    async sendChatText(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('conversationId') conversationId: string,
        @Body() body: { text: string },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.sendChatTextMessage(userId, conversationId, body.text);
    }

    @Post('chat/conversations/:conversationId/send-template')
    async sendChatTemplate(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('conversationId') conversationId: string,
        @Body()
        body: {
            templateName: string;
            language: string;
            previewText?: string;
            components?: any[];
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.sendChatTemplateMessage(userId, conversationId, body);
    }

    @Get('campaigns')
    async getCampaigns(
        @CurrentUser() user: { id?: string; sub?: string },
        @Query('integrationId') integrationId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.getBroadcastCampaigns(userId, integrationId);
    }

    @Get('campaigns/:campaignId')
    async getCampaignDetails(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('campaignId') campaignId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.getBroadcastCampaignDetails(userId, campaignId);
    }

    @Post('campaigns')
    async createBroadcastCampaign(
        @CurrentUser() user: { id?: string; sub?: string },
        @Body()
        body: {
            integrationId: string;
            name: string;
            templateName: string;
            templateLanguage: string;
            templateCategory?: string;
            previewText: string;
            audienceType: 'LIST' | 'CONTACTS' | 'MANUAL';
            listId?: string;
            contactIds?: string[];
            manualNumbers?: string;
            bodyVariables?: string[];
            headerVariables?: string[];
            mediaHeaderType?: string;
            mediaHeaderUrl?: string;
            useContactNameForVar1?: boolean;
            scheduledAt?: string;
        },
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.createBroadcastCampaign(userId, body);
    }

    @Delete('campaigns/:campaignId')
    async deleteBroadcastCampaign(
        @CurrentUser() user: { id?: string; sub?: string },
        @Param('campaignId') campaignId: string,
    ) {
        const userId = user?.id || user?.sub || '';
        return this.wabaService.deleteBroadcastCampaign(userId, campaignId);
    }
}

@Controller('waba/webhook')
export class WabaWebhookController {
    constructor(private readonly wabaService: WabaService) {}

    @Get()
    verifyWebhook(
        @Query('hub.mode') mode: string,
        @Query('hub.verify_token') verifyToken: string,
        @Query('hub.challenge') challenge: string,
    ) {
        return this.wabaService.verifyWebhook(mode, verifyToken, challenge);
    }

    @Post()
    async receiveWebhook(@Body() body: any) {
        await this.wabaService.handleWebhookEvent(body);
        return { status: 'ok' };
    }
}
