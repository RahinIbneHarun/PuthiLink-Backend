import {
  Controller,
  Get,
  Patch,
  Delete,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { NotificationsService } from './notifications.service';
import { NotificationQueryDto } from './dtos/notification-query.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly notificationsService:
      NotificationsService,
  ) {}

  // GET /notifications
  @Get()
  getMyNotifications(
    @Req() req: any,
    @Query() dto: NotificationQueryDto,
  ) {
    return this.notificationsService.getMyNotifications(
      req.user.id,
      dto,
    );
  }

  // GET /notifications/unread-count
  @Get('unread-count')
  getUnreadCount(@Req() req: any) {
    return this.notificationsService.getUnreadCount(
      req.user.id,
    );
  }

  // PATCH /notifications/read-all
  @Patch('read-all')
  markAllAsRead(@Req() req: any) {
    return this.notificationsService.markAllAsRead(
      req.user.id,
    );
  }

  // PATCH /notifications/:id/read
  @Patch(':id/read')
  markAsRead(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.notificationsService.markAsRead(
      id,
      req.user.id,
    );
  }

  // DELETE /notifications/:id
  @Delete(':id')
  deleteNotification(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.notificationsService.deleteNotification(
      id,
      req.user.id,
    );
  }
}