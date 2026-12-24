import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { Follow } from './entities/follow.entity';
import { User } from '../users/entities/user.entity';

import { UserRole } from '../users/enums/user-role.enum';
import { UserStatus } from '../users/enums/user-status.enum';
import { ActivityLogsService } from 'src/activity-logs/activity-logs.service';
import { SearchPeopleDto } from './dtos/search-people.dto';
import { NotificationsService } from 'src/notifications/notifications.service';
import { NotificationType } from 'src/notifications/enums/notification-type.enum';

@Injectable()
export class FollowsService {

  constructor(
    @InjectRepository(Follow)
    private readonly followRepository: Repository<Follow>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly activityLogsService: ActivityLogsService,
    private readonly notificationsService: NotificationsService,
  ) {}


  // ami user hisebe kake follow korbo
  async followUser(
    followerId: string,
    followingId: string,
  ) {
    if (followerId === followingId) {
      throw new BadRequestException(
        'You cannot follow yourself',
      );
    }

    const targetUser =
      await this.userRepository.findOneBy({
        id: followingId,
      });

    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    if (targetUser.status !== UserStatus.ACTIVE) {
      throw new BadRequestException(
        'You cannot follow an inactive user',
      );
    }

    const existingFollow =
      await this.followRepository.findOneBy({
        followerId,
        followingId,
      });

    if (existingFollow) {
      throw new ConflictException(
        'You are already following this user',
      );
    }

    const follow = this.followRepository.create({
      followerId,
      followingId,
    });

    let savedFollow: Follow;

    try {
      savedFollow = await this.followRepository.save(follow);

        await this.notificationsService.createSafely({
          recipientId: followingId,
          actorId: followerId,
          type: NotificationType.FOLLOW,
        });
    } catch (error: any) {
      if (error.code === '23505') {
        throw new ConflictException(
          'You are already following this user',
        );
      }

      throw error;
    }

    await this.activityLogsService.createSafely({
      userId: followerId,
      action: 'USER_FOLLOWED',
      entityType: 'Follow',
      entityId: savedFollow.id,

      details: {
        followingId,
      },
    });

    return {
      message: 'User followed successfully',
      data: {
        ...savedFollow,
        isFollowing: true,
      },
    };
  }



  async getAllFollows(page = 1, limit = 10) {
    page = Number.isSafeInteger(page)
      ? Math.min(1000000, Math.max(1, page))
      : 1;

    limit = Number.isSafeInteger(limit)
      ? Math.min(50, Math.max(1, limit))
      : 10;

    const [follows, total] =
      await this.followRepository.findAndCount({
        relations: {
          follower: true,
          following: true,
        },
        select: {
          id: true,
          followerId: true,
          followingId: true,
          createdAt: true,
          follower: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
          },
          following: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
          },
        },
        skip: (page - 1) * limit,
        take: limit,
        order: {
          createdAt: 'DESC',
          id: 'DESC',
        },
      });

    return {
      message: 'Follow relationships fetched successfully',
      data: follows,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }



  // jodi amk akjn follow kore, thake ami id diye fecth korte parbo and ami jake follow kori take o id diye ber korte parbo
  async getFollowById(
    id: string,
    currentUserId: string,
    currentUserRole: UserRole,
  ) {
    const follow = await this.followRepository.findOne({
      where: { id },
      relations: {
        follower: true,
        following: true,
      },
      select: {
        id: true,
        followerId: true,
        followingId: true,
        createdAt: true,
        follower: {
          id: true,
          firstName: true,
          lastName: true,
          role: true,
        },
        following: {
          id: true,
          firstName: true,
          lastName: true,
          role: true,
        },
      },
    });

    if (!follow) {
      throw new NotFoundException('Follow relationship not found');
    }

    const isInvolved =
      follow.followerId === currentUserId ||
      follow.followingId === currentUserId;

    const isSuperAdmin =
      currentUserRole === UserRole.SUPER_ADMIN;

    if (!isInvolved && !isSuperAdmin) {
      throw new ForbiddenException(
        'You are not allowed to access this relationship',
      );
    }

    return {
      message: 'Follow relationship fetched successfully',
      data: follow,
    };
  }



  async unfollowUser(
    followerId: string,
    followingId: string,
  ) {
    const follow =
      await this.followRepository.findOneBy({
        followerId,
        followingId,
      });

    if (!follow) {
      throw new NotFoundException(
        'Follow relationship not found',
      );
    }

    const followId = follow.id;

    const result =
      await this.followRepository.delete({
        followerId,
        followingId,
      });

    if (result.affected === 0) {
      throw new NotFoundException(
        'Follow relationship not found',
      );
    }

    await this.activityLogsService.createSafely({
      userId: followerId,
      action: 'USER_UNFOLLOWED',
      entityType: 'Follow',
      entityId: followId,

      details: {
        followingId,
      },
    });

    return {
      message: 'User unfollowed successfully',
      data: {
        followingId,
        isFollowing: false,
      },
    };
  }


  async getFollowers(
    userId: string,
    currentUserId: string,
    page = 1,
    limit = 10,
  ) {
    const user = await this.userRepository.findOneBy({
      id: userId,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    page = Number.isSafeInteger(page)
      ? Math.min(1000000, Math.max(1, page))
      : 1;

    limit = Number.isSafeInteger(limit)
      ? Math.min(50, Math.max(1, limit))
      : 10;

    const [follows, total] =
      await this.followRepository.findAndCount({
        where: {
          followingId: userId,
          follower: {
            status: UserStatus.ACTIVE,
          },
        },
        relations: {
          follower: {
            profile: true,
          },
        },
        select: {
          id: true,
          createdAt: true,
          follower: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
            profile: {
              userId: true,
              avatarUrl: true,
              bio: true,
            },
          },
        },
        skip: (page - 1) * limit,
        take: limit,
        order: {
          createdAt: 'DESC',
          id: 'DESC',
        },
      });

      const followingIds =
      await this.getFollowingIds(
        currentUserId,
        follows.map((follow) => follow.follower.id),
      );

    return {
      message: 'Followers fetched successfully',
      data: follows.map((follow) => ({
        followedAt: follow.createdAt,
        user: follow.follower,
        isFollowing: followingIds.has(
          follow.follower.id,
        ),
        isOwner:
          currentUserId === follow.follower.id,
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getFollowing(
    userId: string,
    currentUserId: string,
    page = 1,
    limit = 10,
  ) {
    const user = await this.userRepository.findOneBy({
      id: userId,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    page = Number.isSafeInteger(page)
      ? Math.min(1000000, Math.max(1, page))
      : 1;

    limit = Number.isSafeInteger(limit)
      ? Math.min(50, Math.max(1, limit))
      : 10;

    const [follows, total] =
      await this.followRepository.findAndCount({
        where: {
          followerId: userId,
          following: {
            status: UserStatus.ACTIVE,
          },
        },
        relations: {
          following: {
            profile: true,
          },
        },
        select: {
          id: true,
          createdAt: true,
          following: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
            profile: {
              avatarUrl: true,
              bio: true,
            },
          },
        },
        skip: (page - 1) * limit,
        take: limit,
        order: {
          createdAt: 'DESC',
          id: 'DESC',
        },
      });
      const followingIds =
      await this.getFollowingIds(
        currentUserId,
        follows.map((follow) => follow.following.id),
      );

    return {
      message: 'Following list fetched successfully',
      data: follows.map((follow) => ({
        followedAt: follow.createdAt,
        user: follow.following,
        isFollowing: followingIds.has(
          follow.following.id,
        ),
        isOwner:
          currentUserId === follow.following.id,
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getFollowStatus(
    currentUserId: string,
    targetUserId: string,
  ) {
    const user = await this.userRepository.findOneBy({
      id: targetUserId,
      status: UserStatus.ACTIVE,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const follow =
      await this.followRepository.findOneBy({
        followerId: currentUserId,
        followingId: targetUserId,
      });

    return {
      message: 'Follow status fetched successfully',
      data: {
        userId: targetUserId,
        isFollowing: !!follow,
        isOwner: currentUserId === targetUserId,
      },
    };
  }

  async searchPeople(
    currentUserId: string,
    dto: SearchPeopleDto,
  ) {
    const {
      search,
      page = 1,
      limit = 10,
    } = dto;

    const query = this.userRepository
      .createQueryBuilder('u')

      .leftJoinAndSelect('u.profile', 'profile')

      .select([
        'u.id',
        'u.firstName',
        'u.lastName',
        'profile.userId',
        'profile.avatarUrl',
        'profile.bio',
      ])

      .where('u.status = :status', {
        status: UserStatus.ACTIVE,
      })

      .andWhere('u.id != :currentUserId', {
        currentUserId,
      });

    const searchTerm = search?.trim();

    if (searchTerm) {
      query.andWhere(
        `CONCAT(
          u.firstName,
          ' ',
          u.lastName
        ) ILIKE :search`,
        {
          search: `%${searchTerm}%`,
        },
      );
    }

    const [users, total] = await query
      .orderBy('u.firstName', 'ASC')
      .addOrderBy('u.lastName', 'ASC')
      .addOrderBy('u.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const followingIds =
      await this.getFollowingIds(
        currentUserId,
        users.map((user) => user.id),
      );

    const data = users.map((user) => ({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,

      avatarUrl:
        user.profile?.avatarUrl ?? null,

      bio:
        user.profile?.bio ?? null,

      isFollowing:
        followingIds.has(user.id),
    }));

    return {
      message: 'People fetched successfully',
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }



  private async getFollowingIds(
    currentUserId: string,
    userIds: string[],
  ) {
    if (userIds.length === 0) {
      return new Set<string>();
    }

    const follows =
      await this.followRepository.find({
        where: {
          followerId: currentUserId,
          followingId: In(userIds),
        },
        select: {
          followingId: true,
        },
      });

    return new Set(
      follows.map((follow) => follow.followingId),
    );
  }

}