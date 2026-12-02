import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../core/database/prisma.service';

@Injectable()
export class SmsService {
  private readonly baseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    this.baseUrl = this.configService.get<string>(
      'FAST2SMS_BASE_URL',
      'https://www.fast2sms.com/dev',
    );
  }

  private getPlatformKey(): string {
    return (this.configService.get<string>('FAST2SMS_API_KEY') || '').trim();
  }

  private async resolveActiveKey(userId: string): Promise<{
    apiKey: string;
    integration: {
      id: string;
      dltEntityId: string | null;
      defaultRoute: string;
    };
  }> {
    const integration = await this.prisma.smsIntegration.findUnique({
      where: { userId },
    });

    if (integration && !integration.isConnected) {
      throw new BadRequestException(
        'SMS gateway is disabled. Please enable it in SMS Integrations.',
      );
    }

    const apiKey = (integration?.apiKey || '').trim() || this.getPlatformKey();

    if (!apiKey) {
      throw new BadRequestException(
        'SMS gateway is not configured yet. Please contact support.',
      );
    }

    return {
      apiKey,
      integration: {
        id: integration?.id || 'platform',
        dltEntityId: integration?.dltEntityId || null,
        defaultRoute: integration?.defaultRoute || 'dlt',
      },
    };
  }

  async getIntegration(userId: string) {
    const integration = await this.prisma.smsIntegration.findUnique({
      where: { userId },
    });

    if (!integration) {
      return {
        isConnected: false,
        dltEntityId: '',
        defaultRoute: 'dlt',
      };
    }

    return {
      id: integration.id,
      isConnected: integration.isConnected,
      dltEntityId: integration.dltEntityId || '',
      defaultRoute: integration.defaultRoute,
      updatedAt: integration.updatedAt,
    };
  }

  async upsertIntegration(
    userId: string,
    body: {
      dltEntityId?: string;
      defaultRoute?: string;
    },
  ) {
    const cleanEntityId = (body.dltEntityId || '').trim();
    if (!cleanEntityId || cleanEntityId.length < 6) {
      throw new BadRequestException('Please enter a valid DLT Entity (PE) ID.');
    }

    const allowedRoutes = ['dlt', 'otp', 'q'];
    const defaultRoute = allowedRoutes.includes(body.defaultRoute || '')
      ? (body.defaultRoute as string)
      : 'dlt';

    const saved = await this.prisma.smsIntegration.upsert({
      where: { userId },
      update: {
        usePlatformKey: true,
        dltEntityId: cleanEntityId,
        defaultRoute,
        isConnected: true,
      },
      create: {
        userId,
        provider: 'RESELLER_GATEWAY',
        usePlatformKey: true,
        dltEntityId: cleanEntityId,
        defaultRoute,
        isConnected: true,
      },
    });

    return {
      id: saved.id,
      isConnected: saved.isConnected,
      dltEntityId: saved.dltEntityId || '',
      defaultRoute: saved.defaultRoute,
      updatedAt: saved.updatedAt,
    };
  }

  async disconnectIntegration(userId: string) {
    const existing = await this.prisma.smsIntegration.findUnique({
      where: { userId },
    });
    if (!existing) {
      return { success: true };
    }
    await this.prisma.smsIntegration.delete({
      where: { userId },
    });
    return { success: true };
  }

  async getWalletBalance(userId: string) {
    await this.resolveActiveKey(userId);
    return { status: 'ACTIVE' };
  }

  async getSenderIds(userId: string) {
    return this.prisma.smsSenderId.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createSenderId(
    userId: string,
    body: {
      senderId: string;
      entityId: string;
      route?: string;
      purpose?: string;
    },
  ) {
    const cleanSender = (body.senderId || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,6}$/.test(cleanSender)) {
      throw new BadRequestException(
        'Sender ID must be 3 to 6 uppercase letters or digits (e.g. ABHGYA).',
      );
    }

    const cleanEntity = (body.entityId || '').trim();
    if (!cleanEntity || cleanEntity.length < 6) {
      throw new BadRequestException('Please enter a valid DLT Entity (PE) ID.');
    }

    const allowedRoutes = ['dlt', 'otp', 'q'];
    const route = allowedRoutes.includes(body.route || '')
      ? (body.route as string)
      : 'dlt';

    const existingCount = await this.prisma.smsSenderId.count({
      where: { userId },
    });

    const duplicate = await this.prisma.smsSenderId.findUnique({
      where: { userId_senderId: { userId, senderId: cleanSender } },
    });
    if (duplicate) {
      throw new BadRequestException(
        `Sender ID "${cleanSender}" is already registered.`,
      );
    }

    return this.prisma.smsSenderId.create({
      data: {
        userId,
        senderId: cleanSender,
        entityId: cleanEntity,
        route,
        purpose: (body.purpose || '').trim() || null,
        isDefault: existingCount === 0,
        status: 'ACTIVE',
      },
    });
  }

  async setDefaultSenderId(userId: string, id: string) {
    const target = await this.prisma.smsSenderId.findFirst({
      where: { id, userId },
    });
    if (!target) {
      throw new NotFoundException('Sender ID not found');
    }

    await this.prisma.$transaction([
      this.prisma.smsSenderId.updateMany({
        where: { userId },
        data: { isDefault: false },
      }),
      this.prisma.smsSenderId.update({
        where: { id },
        data: { isDefault: true },
      }),
    ]);

    return { success: true };
  }

  async deleteSenderId(userId: string, id: string) {
    const target = await this.prisma.smsSenderId.findFirst({
      where: { id, userId },
    });
    if (!target) {
      throw new NotFoundException('Sender ID not found');
    }
    await this.prisma.smsSenderId.delete({ where: { id } });
    return { success: true };
  }

  async getTemplates(userId: string) {
    return this.prisma.smsTemplate.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createTemplate(
    userId: string,
    body: {
      name: string;
      senderId: string;
      dltTemplateId: string;
      category?: string;
      content: string;
    },
  ) {
    const name = (body.name || '').trim();
    const senderId = (body.senderId || '').trim().toUpperCase();
    const dltTemplateId = (body.dltTemplateId || '').trim();
    const content = (body.content || '').trim();

    if (!name) {
      throw new BadRequestException('Template name is required.');
    }
    if (!/^[A-Z0-9]{3,6}$/.test(senderId)) {
      throw new BadRequestException('Select a valid registered Sender ID.');
    }
    if (!dltTemplateId || dltTemplateId.length < 6) {
      throw new BadRequestException('Please enter a valid DLT Template ID.');
    }
    if (!content) {
      throw new BadRequestException('Template content cannot be empty.');
    }

    const duplicate = await this.prisma.smsTemplate.findUnique({
      where: { userId_dltTemplateId: { userId, dltTemplateId } },
    });
    if (duplicate) {
      throw new BadRequestException(
        `DLT Template ID "${dltTemplateId}" already exists.`,
      );
    }

    const allowedCategories = ['TRANSACTIONAL', 'PROMOTIONAL', 'OTP', 'SERVICE'];
    const category = allowedCategories.includes(body.category || '')
      ? (body.category as string)
      : 'TRANSACTIONAL';

    return this.prisma.smsTemplate.create({
      data: {
        userId,
        name,
        senderId,
        dltTemplateId,
        category,
        content,
        status: 'ACTIVE',
      },
    });
  }

  async deleteTemplate(userId: string, id: string) {
    const target = await this.prisma.smsTemplate.findFirst({
      where: { id, userId },
    });
    if (!target) {
      throw new NotFoundException('SMS template not found');
    }
    await this.prisma.smsTemplate.delete({ where: { id } });
    return { success: true };
  }

  async getCampaignLogs(userId: string) {
    return this.prisma.smsCampaignLog.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  private normalizeIndianNumbers(raw: string): string[] {
    const tokens = (raw || '')
      .split(/[\s,;]+/)
      .map((t) => t.replace(/\D/g, ''))
      .filter(Boolean)
      .map((digits) => {
        if (digits.length === 12 && digits.startsWith('91')) {
          return digits.slice(2);
        }
        if (digits.length === 11 && digits.startsWith('0')) {
          return digits.slice(1);
        }
        return digits;
      })
      .filter((digits) => /^[6-9]\d{9}$/.test(digits));

    return Array.from(new Set(tokens));
  }

  async sendSms(
    userId: string,
    body: {
      senderId: string;
      route?: string;
      templateId?: string;
      message?: string;
      variables?: string[];
      numbers: string;
    },
  ) {
    const { apiKey } = await this.resolveActiveKey(userId);
    const numbers = this.normalizeIndianNumbers(body.numbers);

    if (numbers.length === 0) {
      throw new BadRequestException(
        'Enter at least one valid 10-digit Indian mobile number.',
      );
    }

    const allowedRoutes = ['dlt', 'otp', 'q'];
    const route = allowedRoutes.includes(body.route || '')
      ? (body.route as string)
      : 'dlt';

    const cleanSender = (body.senderId || '').trim().toUpperCase();
    let finalMessage = (body.message || '').trim();
    let payload: Record<string, any>;

    if (route === 'dlt') {
      if (!body.templateId) {
        throw new BadRequestException(
          'Please select a registered DLT template for DLT SMS.',
        );
      }
      const template = await this.prisma.smsTemplate.findFirst({
        where: { id: body.templateId, userId },
      });
      if (!template) {
        throw new NotFoundException('Selected SMS template not found.');
      }

      const vars = Array.isArray(body.variables)
        ? body.variables.map((v) => String(v || '').trim())
        : [];

      let previewText = template.content;
      vars.forEach((val) => {
        previewText = previewText.replace('{#var#}', val || '{#var#}');
      });
      finalMessage = previewText;

      payload = {
        route: 'dlt',
        sender_id: cleanSender || template.senderId,
        message: template.dltTemplateId,
        variables_values: vars.join('|'),
        flash: 0,
        numbers: numbers.join(','),
      };
    } else if (route === 'otp') {
      const otpVal = (body.variables?.[0] || finalMessage || '').trim();
      if (!otpVal) {
        throw new BadRequestException('OTP value cannot be empty.');
      }
      finalMessage = `OTP: ${otpVal}`;
      payload = {
        route: 'otp',
        variables_values: otpVal,
        flash: 0,
        numbers: numbers.join(','),
      };
    } else {
      if (!finalMessage) {
        throw new BadRequestException('SMS message cannot be empty.');
      }
      payload = {
        route: 'q',
        message: finalMessage,
        flash: 0,
        numbers: numbers.join(','),
      };
    }

    const recipientsPreview =
      numbers.length <= 2
        ? numbers.join(', ')
        : `${numbers.slice(0, 2).join(', ')} +${numbers.length - 2} more`;

    try {
      const res = await fetch(`${this.baseUrl}/bulkV2`, {
        method: 'POST',
        headers: {
          authorization: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const resData = await res.json();

      if (!res.ok || resData?.return === false) {
        const errText = Array.isArray(resData?.message)
          ? resData.message.join(', ')
          : resData?.message || 'Failed to dispatch SMS';

        await this.prisma.smsCampaignLog.create({
          data: {
            userId,
            senderId: cleanSender || 'SMS',
            templateId: body.templateId || null,
            route,
            message: finalMessage,
            recipientCount: numbers.length,
            recipientsPreview,
            status: 'FAILED',
            errorMessage: errText,
          },
        });

        throw new BadRequestException(errText);
      }

      const log = await this.prisma.smsCampaignLog.create({
        data: {
          userId,
          senderId: cleanSender || 'SMS',
          templateId: body.templateId || null,
          route,
          message: finalMessage,
          recipientCount: numbers.length,
          recipientsPreview,
          requestId: resData?.request_id || null,
          status: 'SENT',
        },
      });

      return {
        success: true,
        requestId: log.requestId,
        recipientCount: numbers.length,
        log,
      };
    } catch (err) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      const message =
        err instanceof Error ? err.message : 'SMS gateway request failed';
      await this.prisma.smsCampaignLog.create({
        data: {
          userId,
          senderId: cleanSender || 'SMS',
          templateId: body.templateId || null,
          route,
          message: finalMessage,
          recipientCount: numbers.length,
          recipientsPreview,
          status: 'FAILED',
          errorMessage: message,
        },
      });
      throw new BadRequestException(message);
    }
  }
}
