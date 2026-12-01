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
}
