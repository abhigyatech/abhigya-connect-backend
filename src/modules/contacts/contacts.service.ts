import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizePhone(raw: string): string {
    const digits = (raw || '').replace(/\D/g, '').replace(/^0+/, '');
    if (digits.length === 10) {
      return `91${digits}`;
    }
    return digits;
  }

  async getAll(userId: string) {
    const [contacts, lists] = await Promise.all([
      this.prisma.contact.findMany({
        where: { userId },
        include: {
          lists: {
            include: {
              list: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.contactList.findMany({
        where: { userId },
        include: {
          _count: { select: { members: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      contacts: contacts.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email || '',
        tags: c.tags,
        source: c.source,
        optInStatus: c.optInStatus,
        notes: c.notes,
        createdAt: c.createdAt,
        lists: c.lists.map((m) => m.list),
      })),
      lists: lists.map((l) => ({
        id: l.id,
        name: l.name,
        description: l.description || '',
        memberCount: l._count.members,
        createdAt: l.createdAt,
      })),
    };
  }

  async createContact(
    userId: string,
    body: {
      name: string;
      phone: string;
      email?: string;
      tags?: string[];
      optInStatus?: string;
      notes?: string;
      listIds?: string[];
    },
  ) {
    const name = (body.name || '').trim();
    const phone = this.normalizePhone(body.phone);

    if (!name) {
      throw new BadRequestException('Contact name is required.');
    }
    if (phone.length < 10 || phone.length > 15) {
      throw new BadRequestException(
        'Enter a valid phone number (10–15 digits with country code).',
      );
    }

    const email = (body.email || '').trim() || null;
    const tags = Array.isArray(body.tags)
      ? Array.from(new Set(body.tags.map((t) => t.trim()).filter(Boolean)))
      : [];
    const optInStatus =
      body.optInStatus === 'OPTED_OUT' ? 'OPTED_OUT' : 'OPTED_IN';

    const contact = await this.prisma.contact.upsert({
      where: { userId_phone: { userId, phone } },
      update: {
        name,
        email,
        tags,
        optInStatus,
        notes: (body.notes || '').trim(),
      },
      create: {
        userId,
        name,
        phone,
        email,
        tags,
        optInStatus,
        source: 'MANUAL',
        notes: (body.notes || '').trim(),
      },
    });

    if (Array.isArray(body.listIds)) {
      const validLists = await this.prisma.contactList.findMany({
        where: { userId, id: { in: body.listIds } },
        select: { id: true },
      });

      await this.prisma.contactListMember.deleteMany({
        where: { contactId: contact.id },
      });

      if (validLists.length > 0) {
        await this.prisma.contactListMember.createMany({
          data: validLists.map((l) => ({
            listId: l.id,
            contactId: contact.id,
          })),
          skipDuplicates: true,
        });
      }
    }

    return contact;
  }

  async updateContact(
    userId: string,
    id: string,
    body: {
      name?: string;
      phone?: string;
      email?: string;
      tags?: string[];
      optInStatus?: string;
      notes?: string;
      listIds?: string[];
    },
  ) {
    const existing = await this.prisma.contact.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Contact not found');
    }

    const nextPhone = body.phone
      ? this.normalizePhone(body.phone)
      : existing.phone;
    if (nextPhone.length < 10 || nextPhone.length > 15) {
      throw new BadRequestException('Enter a valid phone number.');
    }

    const updated = await this.prisma.contact.update({
      where: { id: existing.id },
      data: {
        ...(typeof body.name === 'string' && body.name.trim()
          ? { name: body.name.trim() }
          : {}),
        phone: nextPhone,
        ...(typeof body.email === 'string'
          ? { email: body.email.trim() || null }
          : {}),
        ...(Array.isArray(body.tags)
          ? {
              tags: Array.from(
                new Set(body.tags.map((t) => t.trim()).filter(Boolean)),
              ),
            }
          : {}),
        ...(body.optInStatus === 'OPTED_IN' ||
        body.optInStatus === 'OPTED_OUT'
          ? { optInStatus: body.optInStatus }
          : {}),
        ...(typeof body.notes === 'string'
          ? { notes: body.notes.trim() }
          : {}),
      },
    });

    if (Array.isArray(body.listIds)) {
      const validLists = await this.prisma.contactList.findMany({
        where: { userId, id: { in: body.listIds } },
        select: { id: true },
      });

      await this.prisma.contactListMember.deleteMany({
        where: { contactId: existing.id },
      });

      if (validLists.length > 0) {
        await this.prisma.contactListMember.createMany({
          data: validLists.map((l) => ({
            listId: l.id,
            contactId: existing.id,
          })),
          skipDuplicates: true,
        });
      }
    }

    return updated;
  }

  async deleteContact(userId: string, id: string) {
    const existing = await this.prisma.contact.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Contact not found');
    }
    await this.prisma.contact.delete({ where: { id: existing.id } });
    return { success: true };
  }

  async bulkDeleteContacts(userId: string, ids: string[]) {
    if (!Array.isArray(ids) || ids.length === 0) {
      return { deleted: 0 };
    }
    const res = await this.prisma.contact.deleteMany({
      where: { userId, id: { in: ids } },
    });
    return { deleted: res.count };
  }

  async importContacts(
    userId: string,
    body: {
      rows: Array<{
        name: string;
        phone: string;
        email?: string;
        tags?: string[];
      }>;
      listId?: string;
    },
  ) {
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) {
      throw new BadRequestException('No valid contact rows to import.');
    }

    let targetListId: string | null = null;
    if (body.listId) {
      const list = await this.prisma.contactList.findFirst({
        where: { id: body.listId, userId },
      });
      if (list) targetListId = list.id;
    }

    let importedCount = 0;
    let skippedCount = 0;

    for (const row of rows.slice(0, 1000)) {
      const phone = this.normalizePhone(row.phone || '');
      const name = (row.name || '').trim() || `+${phone}`;
      if (phone.length < 10 || phone.length > 15) {
        skippedCount++;
        continue;
      }

      const tags = Array.isArray(row.tags)
        ? Array.from(new Set(row.tags.map((t) => t.trim()).filter(Boolean)))
        : [];

      const contact = await this.prisma.contact.upsert({
        where: { userId_phone: { userId, phone } },
        update: {
          name,
          ...(row.email?.trim() ? { email: row.email.trim() } : {}),
          ...(tags.length > 0 ? { tags } : {}),
        },
        create: {
          userId,
          name,
          phone,
          email: row.email?.trim() || null,
          tags,
          source: 'CSV_IMPORT',
          optInStatus: 'OPTED_IN',
        },
      });

      if (targetListId) {
        await this.prisma.contactListMember
          .create({
            data: { listId: targetListId, contactId: contact.id },
          })
          .catch(() => null);
      }

      importedCount++;
    }

    return { importedCount, skippedCount };
  }

  async createList(
    userId: string,
    body: { name: string; description?: string },
  ) {
    const name = (body.name || '').trim();
    if (!name) {
      throw new BadRequestException('List name is required.');
    }

    const existing = await this.prisma.contactList.findUnique({
      where: { userId_name: { userId, name } },
    });
    if (existing) {
      throw new BadRequestException(`List "${name}" already exists.`);
    }

    return this.prisma.contactList.create({
      data: {
        userId,
        name,
        description: (body.description || '').trim() || null,
      },
    });
  }

  async deleteList(userId: string, id: string) {
    const existing = await this.prisma.contactList.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Contact list not found');
    }
    await this.prisma.contactList.delete({ where: { id: existing.id } });
    return { success: true };
  }

  async addMembersToList(
    userId: string,
    listId: string,
    contactIds: string[],
  ) {
    const list = await this.prisma.contactList.findFirst({
      where: { id: listId, userId },
    });
    if (!list) {
      throw new NotFoundException('Contact list not found');
    }

    const validContacts = await this.prisma.contact.findMany({
      where: { userId, id: { in: contactIds || [] } },
      select: { id: true },
    });

    if (validContacts.length === 0) {
      return { added: 0 };
    }

    const res = await this.prisma.contactListMember.createMany({
      data: validContacts.map((c) => ({
        listId: list.id,
        contactId: c.id,
      })),
      skipDuplicates: true,
    });

    return { added: res.count };
  }
}
