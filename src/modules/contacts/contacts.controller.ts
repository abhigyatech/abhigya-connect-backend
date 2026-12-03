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
import { ContactsService } from './contacts.service';

@Controller('contacts')
@UseGuards(JwtAuthGuard)
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Get()
  async getAll(@CurrentUser() user: { id?: string; sub?: string }) {
    const userId = user?.id || user?.sub || '';
    return this.contactsService.getAll(userId);
  }

  @Post()
  async createContact(
    @CurrentUser() user: { id?: string; sub?: string },
    @Body()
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
    const userId = user?.id || user?.sub || '';
    return this.contactsService.createContact(userId, body);
  }

  @Patch(':id')
  async updateContact(
    @CurrentUser() user: { id?: string; sub?: string },
    @Param('id') id: string,
    @Body()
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
    const userId = user?.id || user?.sub || '';
    return this.contactsService.updateContact(userId, id, body);
  }

  @Delete(':id')
  async deleteContact(
    @CurrentUser() user: { id?: string; sub?: string },
    @Param('id') id: string,
  ) {
    const userId = user?.id || user?.sub || '';
    return this.contactsService.deleteContact(userId, id);
  }

  @Post('bulk-delete')
  async bulkDelete(
    @CurrentUser() user: { id?: string; sub?: string },
    @Body() body: { ids: string[] },
  ) {
    const userId = user?.id || user?.sub || '';
    return this.contactsService.bulkDeleteContacts(userId, body.ids);
  }

  @Post('import')
  async importContacts(
    @CurrentUser() user: { id?: string; sub?: string },
    @Body()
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
    const userId = user?.id || user?.sub || '';
    return this.contactsService.importContacts(userId, body);
  }

  @Post('lists')
  async createList(
    @CurrentUser() user: { id?: string; sub?: string },
    @Body() body: { name: string; description?: string },
  ) {
    const userId = user?.id || user?.sub || '';
    return this.contactsService.createList(userId, body);
  }

  @Delete('lists/:id')
  async deleteList(
    @CurrentUser() user: { id?: string; sub?: string },
    @Param('id') id: string,
  ) {
    const userId = user?.id || user?.sub || '';
    return this.contactsService.deleteList(userId, id);
  }

  @Post('lists/:id/members')
  async addMembersToList(
    @CurrentUser() user: { id?: string; sub?: string },
    @Param('id') id: string,
    @Body() body: { contactIds: string[] },
  ) {
    const userId = user?.id || user?.sub || '';
    return this.contactsService.addMembersToList(userId, id, body.contactIds);
  }
}
