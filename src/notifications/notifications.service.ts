import {
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  Repository,
  IsNull,
  FindOptionsWhere,
} from 'typeorm';

import { Notification } from './entities/notification.entity';
import { CreateNotificationDto } from './dtos/create-notification.dto';
import { NotificationQueryDto } from './dtos/notification-query.dto';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger( NotificationsService.name, );

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
  ) {}

  // Create a notification internally
  async create(dto: CreateNotificationDto) {
    // Prevent self-notification
    if (dto.actorId === dto.recipientId) {
      return null;
    }

    const notification =
      this.notificationRepository.create({
        recipientId: dto.recipientId,
        actorId: dto.actorId,
        type: dto.type,
        postId: dto.postId ?? null,
        commentId: dto.commentId ?? null,
        readAt: null,
      });

    return this.notificationRepository.save(notification);
  }

  // Create notification without breaking the main user action
  async createSafely(dto: CreateNotificationDto) {
    try {
      return await this.create(dto);
    } catch (error) {
      this.logger.error(
        'Failed to create notification',
        error instanceof Error ? error.stack : undefined,
      );

      return null;
    }
  }

  // Get current user's notifications
  async getMyNotifications(userId: string,dto: NotificationQueryDto,) 
  {
    const { page, limit, filter } = dto;
    const where: FindOptionsWhere<Notification> = {
      recipientId: userId,
    };

    if (filter === 'unread') {
      where.readAt = IsNull();
    }

    const [notifications, total] =
      await this.notificationRepository.findAndCount({
        where,
        relations: {
          actor: {
            profile: true,
          },
        },
        select: {
          id: true,
          type: true,
          postId: true,
          commentId: true,
          readAt: true,
          createdAt: true,
          actor: {
            id: true,
            firstName: true,
            lastName: true,

            profile: {
              userId: true,
              avatarUrl: true,
            },
          },
        },

        order: {
          createdAt: 'DESC',
          id: 'DESC',
        },

        skip: (page - 1) * limit,
        take: limit,
      });

    return {
      message: 'Notifications fetched successfully',

      data: notifications.map((notification) => ({
        id: notification.id,
        type: notification.type,
        postId: notification.postId,
        commentId: notification.commentId,
        readAt: notification.readAt,
        isRead: notification.readAt !== null,
        createdAt: notification.createdAt,

        actor: {
          id: notification.actor.id,
          firstName: notification.actor.firstName,
          lastName: notification.actor.lastName,
          avatarUrl:
            notification.actor.profile?.avatarUrl ?? null,
        },
      })),

      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // Get unread notification count
  async getUnreadCount(userId: string) {
    const unreadCount = await this.notificationRepository.count({
                            where: {
                            recipientId: userId,
                            readAt: IsNull(),
                            },
                        });
    return {
      message: 'Unread notification count fetched successfully',
      data: {
        unreadCount,
      },
    };
  }

  // Mark a single notification as read
  async markAsRead(id: string, userId: string) {
    await this.notificationRepository.update(
      {
        id,
        recipientId: userId,
        readAt: IsNull(),
      },
      {
        readAt: new Date(),
      },
    );

    const notification =
      await this.notificationRepository.findOne({
        where: {
          id,
          recipientId: userId,
        },
      });

    if (!notification) {
      throw new NotFoundException(
        'Notification not found',
      );
    }

    return {
      message: 'Notification marked as read',

      data: {
        id: notification.id,
        isRead: true,
        readAt: notification.readAt,
      },
    };
  }

  // Mark all notifications as read
  async markAllAsRead(userId: string) {
    const result =
      await this.notificationRepository.update(
        {
          recipientId: userId,
          readAt: IsNull(),
        },
        {
          readAt: new Date(),
        },
      );

    return {
      message: 'All notifications marked as read',

      data: {
        updatedCount: result.affected ?? 0,
      },
    };
  }

  // Delete notification
  async deleteNotification(id: string, userId: string) {
    const result =
      await this.notificationRepository.delete({
        id,
        recipientId: userId,
      });

    if (!result.affected) {
      throw new NotFoundException(
        'Notification not found',
      );
    }

    return {
      message: 'Notification deleted successfully',
    };
  }
}