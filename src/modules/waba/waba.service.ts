import {
    Injectable,
    BadRequestException,
    NotFoundException,
    Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../core/database/prisma.service';
import { ConnectWabaInput } from './dto/connect-waba.input';

@Injectable()
export class WabaService {
    private readonly logger = new Logger(WabaService.name);
    private readonly graphUrl: string;

    constructor(
        private readonly prisma: PrismaService,
        private readonly configService: ConfigService,
    ) {
        const version = this.configService.get<string>('META_GRAPH_VERSION', 'v22.0');
        this.graphUrl = `https://graph.facebook.com/${version}`;
    }

    async getAllByUser(userId: string) {
        return this.prisma.wabaIntegration.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
        });
    }

    async getAccountDetails(userId: string, integrationId: string) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const headers = { Authorization: `Bearer ${integration.accessToken}` };
        const appId = this.configService.get<string>('META_APP_ID');
        const appSecret = this.configService.get<string>('META_APP_SECRET');

        const [phoneRes, wabaRes, profileRes, debugRes] = await Promise.all([
            fetch(
                `${this.graphUrl}/${integration.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier,status,name_status`,
                { headers },
            ).catch(() => null),
            fetch(
                `${this.graphUrl}/${integration.wabaId}?fields=name,account_review_status,business_verification_status,currency,timezone_id`,
                { headers },
            ).catch(() => null),
            fetch(
                `${this.graphUrl}/${integration.phoneNumberId}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`,
                { headers },
            ).catch(() => null),
            appId && appSecret
                ? fetch(
                      `${this.graphUrl}/debug_token?input_token=${encodeURIComponent(integration.accessToken)}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`,
                  ).catch(() => null)
                : Promise.resolve(null),
        ]);

        const phoneData = phoneRes && phoneRes.ok ? await phoneRes.json() : null;
        const wabaData = wabaRes && wabaRes.ok ? await wabaRes.json() : null;
        const profileRaw = profileRes && profileRes.ok ? await profileRes.json() : null;
        const debugRaw = debugRes && debugRes.ok ? await debugRes.json() : null;

        const profileData = Array.isArray(profileRaw?.data)
            ? profileRaw.data[0] || null
            : null;
        const debugData = debugRaw?.data || null;

        return {
            phone: phoneData
                ? {
                      displayPhoneNumber: phoneData.display_phone_number || integration.phoneNumber,
                      verifiedName: phoneData.verified_name || integration.businessName,
                      qualityRating: phoneData.quality_rating || 'UNKNOWN',
                      messagingLimitTier: phoneData.messaging_limit_tier || 'UNKNOWN',
                      status: phoneData.status || 'UNKNOWN',
                      nameStatus: phoneData.name_status || 'UNKNOWN',
                  }
                : null,
            waba: wabaData
                ? {
                      name: wabaData.name || integration.businessName,
                      accountReviewStatus: wabaData.account_review_status || 'UNKNOWN',
                      businessVerificationStatus:
                          wabaData.business_verification_status || 'UNKNOWN',
                      currency: wabaData.currency || null,
                      timezoneId: wabaData.timezone_id || null,
                  }
                : null,
            profile: profileData
                ? {
                      about: profileData.about || '',
                      address: profileData.address || '',
                      description: profileData.description || '',
                      email: profileData.email || '',
                      profilePictureUrl: profileData.profile_picture_url || '',
                      websites: Array.isArray(profileData.websites)
                          ? profileData.websites
                          : [],
                      vertical: profileData.vertical || 'UNDEFINED',
                  }
                : null,
            tokenHealth: debugData
                ? {
                      isValid: Boolean(debugData.is_valid),
                      type: debugData.type || 'UNKNOWN',
                      expiresAt: debugData.expires_at || 0,
                      scopes: Array.isArray(debugData.scopes) ? debugData.scopes : [],
                  }
                : null,
        };
    }

    async updateBusinessProfile(
        userId: string,
        integrationId: string,
        body: {
            about?: string;
            address?: string;
            description?: string;
            email?: string;
            vertical?: string;
            websites?: string[];
        },
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const payload: Record<string, any> = {
            messaging_product: 'whatsapp',
        };

        if (typeof body.about === 'string') {
            const trimmed = body.about.trim();
            if (trimmed.length > 139) {
                throw new BadRequestException('About text cannot exceed 139 characters.');
            }
            payload.about = trimmed;
        }

        if (typeof body.description === 'string') {
            const trimmed = body.description.trim();
            if (trimmed.length > 512) {
                throw new BadRequestException('Description cannot exceed 512 characters.');
            }
            payload.description = trimmed;
        }

        if (typeof body.address === 'string') {
            const trimmed = body.address.trim();
            if (trimmed.length > 256) {
                throw new BadRequestException('Address cannot exceed 256 characters.');
            }
            payload.address = trimmed;
        }

        if (typeof body.email === 'string') {
            const trimmed = body.email.trim();
            if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
                throw new BadRequestException('Please enter a valid support email address.');
            }
            payload.email = trimmed;
        }

        if (typeof body.vertical === 'string' && body.vertical.trim()) {
            payload.vertical = body.vertical.trim();
        }

        if (Array.isArray(body.websites)) {
            const cleanedSites = body.websites
                .map((w) => (typeof w === 'string' ? w.trim() : ''))
                .filter(Boolean)
                .slice(0, 2);

            for (const site of cleanedSites) {
                if (!/^https?:\/\/.+/i.test(site)) {
                    throw new BadRequestException(
                        'Website URLs must start with http:// or https://',
                    );
                }
            }
            payload.websites = cleanedSites;
        }

        const res = await fetch(
            `${this.graphUrl}/${integration.phoneNumberId}/whatsapp_business_profile`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${integration.accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            },
        );

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to update WhatsApp Business profile on Meta',
            );
        }

        return { success: true };
    }

    async getAvailableWabaAccounts(userId: string, integrationId: string) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const headers = { Authorization: `Bearer ${integration.accessToken}` };
        const wabaMap = new Map<string, { wabaId: string; wabaName: string }>();
        wabaMap.set(integration.wabaId, {
            wabaId: integration.wabaId,
            wabaName: integration.businessName || 'Current WABA',
        });

        const appId = this.configService.get<string>('META_APP_ID');
        const appSecret = this.configService.get<string>('META_APP_SECRET');

        const [bizRes, debugRes] = await Promise.all([
            fetch(
                `${this.graphUrl}/me/businesses?fields=id,name,owned_whatsapp_business_accounts{id,name},client_whatsapp_business_accounts{id,name}`,
                { headers },
            ).catch(() => null),
            appId && appSecret
                ? fetch(
                      `${this.graphUrl}/debug_token?input_token=${encodeURIComponent(integration.accessToken)}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`,
                  ).catch(() => null)
                : Promise.resolve(null),
        ]);

        if (bizRes && bizRes.ok) {
            const bizData = await bizRes.json();
            const businesses = Array.isArray(bizData?.data) ? bizData.data : [];
            for (const biz of businesses) {
                const owned = Array.isArray(biz?.owned_whatsapp_business_accounts?.data)
                    ? biz.owned_whatsapp_business_accounts.data
                    : [];
                const client = Array.isArray(biz?.client_whatsapp_business_accounts?.data)
                    ? biz.client_whatsapp_business_accounts.data
                    : [];
                for (const w of [...owned, ...client]) {
                    if (w?.id) {
                        wabaMap.set(w.id, {
                            wabaId: w.id,
                            wabaName: w.name || biz.name || 'WhatsApp Business Account',
                        });
                    }
                }
            }
        }

        if (debugRes && debugRes.ok) {
            const debugJson = await debugRes.json();
            const granular = Array.isArray(debugJson?.data?.granular_scopes)
                ? debugJson.data.granular_scopes
                : [];
            for (const scope of granular) {
                const targetIds = Array.isArray(scope?.target_ids) ? scope.target_ids : [];
                for (const id of targetIds) {
                    if (typeof id === 'string' && /^\d+$/.test(id) && !wabaMap.has(id)) {
                        wabaMap.set(id, {
                            wabaId: id,
                            wabaName: 'WhatsApp Business Account',
                        });
                    }
                }
            }
        }

        const results = await Promise.all(
            Array.from(wabaMap.values()).map(async (entry) => {
                try {
                    const [wRes, pRes] = await Promise.all([
                        fetch(`${this.graphUrl}/${entry.wabaId}?fields=id,name`, { headers }),
                        fetch(
                            `${this.graphUrl}/${entry.wabaId}/phone_numbers?fields=id,display_phone_number,verified_name`,
                            { headers },
                        ),
                    ]);

                    if (!wRes.ok) return null;
                    const wData = await wRes.json();
                    const pData = pRes.ok ? await pRes.json() : { data: [] };
                    const phoneNumbers = Array.isArray(pData?.data)
                        ? pData.data.map((p: any) => ({
                              id: p.id,
                              displayPhoneNumber: p.display_phone_number || '',
                              verifiedName: p.verified_name || wData?.name || entry.wabaName,
                          }))
                        : [];

                    return {
                        wabaId: entry.wabaId,
                        wabaName: wData?.name || entry.wabaName,
                        phoneNumbers,
                    };
                } catch {
                    return null;
                }
            }),
        );

        return results.filter(Boolean);
    }

    async switchWabaLink(
        userId: string,
        integrationId: string,
        body: { wabaId: string; phoneNumberId?: string },
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const nextWabaId = (body.wabaId || '').trim();
        if (!/^\d+$/.test(nextWabaId)) {
            throw new BadRequestException('WABA ID must be a valid numeric ID.');
        }

        const headers = { Authorization: `Bearer ${integration.accessToken}` };

        const wabaRes = await fetch(
            `${this.graphUrl}/${nextWabaId}?fields=id,name`,
            { headers },
        );
        const wabaData = await wabaRes.json();
        if (!wabaRes.ok) {
            throw new BadRequestException(
                wabaData?.error?.message ||
                    'Cannot access this WABA ID with your current connection token.',
            );
        }

        const phonesRes = await fetch(
            `${this.graphUrl}/${nextWabaId}/phone_numbers?fields=id,display_phone_number,verified_name`,
            { headers },
        );
        const phonesData = await phonesRes.json();
        const phoneList: Array<{
            id: string;
            display_phone_number?: string;
            verified_name?: string;
        }> = Array.isArray(phonesData?.data) ? phonesData.data : [];

        const requestedPhoneId = (body.phoneNumberId || '').trim();
        let matchedPhone = requestedPhoneId
            ? phoneList.find((p) => p.id === requestedPhoneId)
            : phoneList.find((p) => p.id === integration.phoneNumberId) || phoneList[0];

        if (requestedPhoneId && !matchedPhone) {
            throw new BadRequestException(
                `Phone Number ID ${requestedPhoneId} does not belong to WABA ${nextWabaId}.`,
            );
        }

        if (!matchedPhone) {
            throw new BadRequestException(
                `No phone numbers found under WABA ${nextWabaId}.`,
            );
        }

        await fetch(`${this.graphUrl}/${nextWabaId}/subscribed_apps`, {
            method: 'POST',
            headers,
        }).catch(() => null);

        return this.prisma.wabaIntegration.update({
            where: { id: integration.id },
            data: {
                wabaId: nextWabaId,
                phoneNumberId: matchedPhone.id,
                phoneNumber: matchedPhone.display_phone_number || integration.phoneNumber,
                businessName:
                    matchedPhone.verified_name || wabaData.name || integration.businessName,
            },
        });
    }

    async getPhoneNumbers(userId: string, integrationId: string) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const res = await fetch(
            `${this.graphUrl}/${integration.wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,messaging_limit_tier,status,name_status,code_verification_status,is_official_business_account,throughput&limit=50`,
            {
                headers: { Authorization: `Bearer ${integration.accessToken}` },
            },
        );

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to fetch WABA phone numbers from Meta',
            );
        }

        const list = Array.isArray(data?.data) ? data.data : [];
        return list.map((item: any) => ({
            id: item.id,
            displayPhoneNumber: item.display_phone_number || '',
            verifiedName: item.verified_name || 'WhatsApp Business',
            qualityRating: item.quality_rating || 'UNKNOWN',
            messagingLimitTier: item.messaging_limit_tier || 'UNKNOWN',
            status: item.status || 'UNKNOWN',
            nameStatus: item.name_status || 'UNKNOWN',
            codeVerificationStatus: item.code_verification_status || 'UNKNOWN',
            isOfficialBusinessAccount: Boolean(item.is_official_business_account),
            throughputLevel: item.throughput?.level || null,
            isActive: item.id === integration.phoneNumberId,
        }));
    }

    async registerPhoneNumber(
        userId: string,
        integrationId: string,
        phoneNumberId: string,
        pin: string,
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const cleanPin = (pin || '').trim();
        if (!/^\d{6}$/.test(cleanPin)) {
            throw new BadRequestException('Two-step verification PIN must be exactly 6 digits.');
        }

        const res = await fetch(`${this.graphUrl}/${phoneNumberId}/register`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${integration.accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                messaging_product: 'whatsapp',
                pin: cleanPin,
            }),
        });

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to register phone number on Cloud API',
            );
        }

        return { success: true };
    }

    async deregisterPhoneNumber(
        userId: string,
        integrationId: string,
        phoneNumberId: string,
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const res = await fetch(`${this.graphUrl}/${phoneNumberId}/deregister`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${integration.accessToken}`,
                'Content-Type': 'application/json',
            },
        });

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to deregister phone number',
            );
        }

        return { success: true };
    }

    async requestPhoneVerificationCode(
        userId: string,
        integrationId: string,
        phoneNumberId: string,
        body: { codeMethod: 'SMS' | 'VOICE'; language?: string },
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const method = body.codeMethod === 'VOICE' ? 'VOICE' : 'SMS';
        const res = await fetch(`${this.graphUrl}/${phoneNumberId}/request_code`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${integration.accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                code_method: method,
                language: body.language || 'en_US',
            }),
        });

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to request verification code',
            );
        }

        return { success: true };
    }

    async verifyPhoneCode(
        userId: string,
        integrationId: string,
        phoneNumberId: string,
        code: string,
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const cleanCode = (code || '').trim();
        if (!/^\d{4,8}$/.test(cleanCode)) {
            throw new BadRequestException('Enter a valid numeric verification code.');
        }

        const res = await fetch(`${this.graphUrl}/${phoneNumberId}/verify_code`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${integration.accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ code: cleanCode }),
        });

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to verify code',
            );
        }

        return { success: true };
    }

    async setTwoStepPin(
        userId: string,
        integrationId: string,
        phoneNumberId: string,
        pin: string,
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const cleanPin = (pin || '').trim();
        if (!/^\d{6}$/.test(cleanPin)) {
            throw new BadRequestException('Two-step verification PIN must be exactly 6 digits.');
        }

        const res = await fetch(`${this.graphUrl}/${phoneNumberId}`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${integration.accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ pin: cleanPin }),
        });

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to update two-step verification PIN',
            );
        }

        return { success: true };
    }

    async connectEmbeddedSignup(userId: string, input: ConnectWabaInput) {
        const appId = this.configService.get<string>('META_APP_ID');
        const appSecret = this.configService.get<string>('META_APP_SECRET');

        if (!appId || !appSecret) {
            throw new BadRequestException(
                'META_APP_ID and META_APP_SECRET must be configured in backend/.env',
            );
        }

        const tokenUrl = `${this.graphUrl}/oauth/access_token?client_id=${appId}&client_secret=${appSecret}&code=${input.code}`;
        const tokenRes = await fetch(tokenUrl);
        const tokenData = await tokenRes.json();

        if (!tokenRes.ok || !tokenData.access_token) {
            throw new BadRequestException(
                tokenData?.error?.message || 'Failed to exchange Meta authorization code',
            );
        }

        const accessToken = tokenData.access_token;

        const subscribeRes = await fetch(
            `${this.graphUrl}/${input.wabaId}/subscribed_apps`,
            {
                method: 'POST',
                headers: { Authorization: `Bearer ${accessToken}` },
            },
        );

        if (!subscribeRes.ok) {
            const subErr = await subscribeRes.json();
            throw new BadRequestException(
                subErr?.error?.message || 'Failed to subscribe app webhooks to WABA',
            );
        }

        let phoneNumberId = input.phoneNumberId;
        if (!phoneNumberId) {
            const phoneListRes = await fetch(
                `${this.graphUrl}/${input.wabaId}/phone_numbers`,
                {
                    headers: { Authorization: `Bearer ${accessToken}` },
                },
            );
            if (phoneListRes.ok) {
                const phoneListData = await phoneListRes.json();
                if (phoneListData?.data?.length > 0) {
                    phoneNumberId = phoneListData.data[0].id;
                }
            }
        }

        if (!phoneNumberId) {
            throw new BadRequestException('No Phone Number ID found for this WABA');
        }

        if (input.connectionType === 'EMBEDDED_FRESH') {
            await fetch(`${this.graphUrl}/${phoneNumberId}/register`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    pin: '123456',
                }),
            }).catch(() => null);
        }

        let phoneNumber = '';
        let businessName = 'WhatsApp Business';

        const phoneRes = await fetch(
            `${this.graphUrl}/${phoneNumberId}?fields=display_phone_number,verified_name`,
            {
                headers: { Authorization: `Bearer ${accessToken}` },
            },
        );

        if (phoneRes.ok) {
            const phoneData = await phoneRes.json();
            phoneNumber = phoneData.display_phone_number || '';
            businessName = phoneData.verified_name || 'WhatsApp Business';
        } else {
            phoneNumber = phoneNumberId;
        }

        return this.prisma.wabaIntegration.upsert({
            where: {
                userId_phoneNumberId: {
                    userId,
                    phoneNumberId,
                },
            },
            update: {
                wabaId: input.wabaId,
                phoneNumber,
                businessName,
                accessToken,
                connectionType: input.connectionType,
                isConnected: true,
            },
            create: {
                userId,
                wabaId: input.wabaId,
                phoneNumberId,
                phoneNumber,
                businessName,
                accessToken,
                connectionType: input.connectionType,
                isConnected: true,
            },
        });
    }

    async disconnect(userId: string, integrationId: string) {
        const existing = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!existing) {
            throw new NotFoundException('WABA integration not found');
        }

        const otherNumbersInSameWaba = await this.prisma.wabaIntegration.count({
            where: {
                userId,
                wabaId: existing.wabaId,
                id: { not: integrationId },
            },
        });

        if (otherNumbersInSameWaba === 0) {
            await fetch(`${this.graphUrl}/${existing.wabaId}/subscribed_apps`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${existing.accessToken}` },
            }).catch(() => null);
        }

        await this.prisma.wabaIntegration.delete({
            where: { id: integrationId },
        });

        return true;
    }

    async getTemplates(userId: string, integrationId: string) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const res = await fetch(
            `${this.graphUrl}/${integration.wabaId}/message_templates?fields=name,status,category,language,components,id,rejected_reason,quality_score&limit=100`,
            {
                headers: { Authorization: `Bearer ${integration.accessToken}` },
            },
        );

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to fetch WhatsApp templates from Meta',
            );
        }

        return data.data || [];
    }

    async createTemplate(
        userId: string,
        integrationId: string,
        templateData: {
            name: string;
            category: string;
            language: string;
            components: any[];
        },
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const res = await fetch(
            `${this.graphUrl}/${integration.wabaId}/message_templates`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${integration.accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(templateData),
            },
        );

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to create WhatsApp template on Meta',
            );
        }

        return data;
    }

    async updateTemplate(
        userId: string,
        integrationId: string,
        templateId: string,
        templateData: {
            category?: string;
            components: any[];
        },
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const res = await fetch(`${this.graphUrl}/${templateId}`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${integration.accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(templateData),
        });

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to update WhatsApp template on Meta',
            );
        }

        return data;
    }

    async sendTestTemplate(
        userId: string,
        integrationId: string,
        data: {
            to: string;
            templateName: string;
            language: string;
            components?: any[];
        },
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const cleanedTo = (data.to || '').replace(/\D/g, '');
        if (cleanedTo.length < 10 || cleanedTo.length > 15) {
            throw new BadRequestException(
                'Enter a valid WhatsApp number with country code (10–15 digits, e.g. 919876543210).',
            );
        }

        const payload: Record<string, any> = {
            messaging_product: 'whatsapp',
            to: cleanedTo,
            type: 'template',
            template: {
                name: data.templateName,
                language: { code: data.language },
            },
        };

        if (data.components && data.components.length > 0) {
            payload.template.components = data.components;
        }

        const endpoint = `${this.graphUrl}/${integration.phoneNumberId}/messages`;
        const token = integration.accessToken || '';
        const maskedToken =
            token.length > 20
                ? `${token.slice(0, 14)}...${token.slice(-6)} (len=${token.length})`
                : `len=${token.length}`;

        const curlPreview = [
            `curl -X POST '${endpoint}'`,
            `  -H 'Authorization: Bearer <ACCESS_TOKEN>'`,
            `  -H 'Content-Type: application/json'`,
            `  -d '${JSON.stringify(payload)}'`,
        ].join(' \\\n');

        this.logger.log(
            `[sendTestTemplate] Integration=${JSON.stringify({
                id: integration.id,
                wabaId: integration.wabaId,
                phoneNumberId: integration.phoneNumberId,
                phoneNumber: integration.phoneNumber,
                businessName: integration.businessName,
                connectionType: integration.connectionType,
                tokenPreview: maskedToken,
            })}`,
        );
        this.logger.log(`[sendTestTemplate] cURL:\n${curlPreview}`);

        const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${integration.accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        });

        const resData = await res.json();
        this.logger.log(
            `[sendTestTemplate] Meta Response (${res.status}): ${JSON.stringify(resData)}`,
        );

        if (!res.ok) {
            const appId = this.configService.get<string>('META_APP_ID');
            const appSecret = this.configService.get<string>('META_APP_SECRET');
            if (appId && appSecret) {
                try {
                    const debugRes = await fetch(
                        `${this.graphUrl}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`,
                    );
                    const debugData = await debugRes.json();
                    this.logger.error(
                        `[sendTestTemplate] Token Debug Info: ${JSON.stringify(debugData)}`,
                    );
                } catch (debugErr) {
                    this.logger.error(
                        `[sendTestTemplate] Failed to fetch debug_token: ${debugErr instanceof Error ? debugErr.message : String(debugErr)}`,
                    );
                }
            }

            throw new BadRequestException(
                resData?.error?.message || 'Failed to send test WhatsApp message via Meta',
            );
        }

        return {
            success: true,
            messageId: resData?.messages?.[0]?.id || null,
            to: cleanedTo,
        };
    }

    async deleteTemplate(
        userId: string,
        integrationId: string,
        templateName: string,
    ) {
        const integration = await this.prisma.wabaIntegration.findFirst({
            where: { id: integrationId, userId },
        });

        if (!integration) {
            throw new NotFoundException('WABA integration not found');
        }

        const res = await fetch(
            `${this.graphUrl}/${integration.wabaId}/message_templates?name=${encodeURIComponent(templateName)}`,
            {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${integration.accessToken}` },
            },
        );

        const data = await res.json();
        if (!res.ok) {
            throw new BadRequestException(
                data?.error?.message || 'Failed to delete WhatsApp template from Meta',
            );
        }

        return data?.success || true;
    }
}
