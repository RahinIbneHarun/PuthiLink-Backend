import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Reaction } from './entities/reaction.entity';
import { Post } from '../posts/entities/post.entity';

import { CreateReactionDto } from './dtos/create-reaction.dto';
import { UpdateReactionDto } from './dtos/update-reaction.dto';

import { UserRole } from '../users/enums/user-role.enum';
import { ActivityLogsService } from 'src/activity-logs/activity-logs.service';
import { UserStatus } from 'src/users/enums/user-status.enum';
import { SetReactionDto } from './dtos/set-reaction.dto';
import { ReactionType } from './enums/reaction-type.enum';
import { NotificationsService } from 'src/notifications/notifications.service';
import { NotificationType } from 'src/notifications/enums/notification-type.enum';

@Injectable()
export class ReactionsService 
{
    constructor(
        @InjectRepository(Reaction)
        private readonly reactionRepository: Repository<Reaction>,

        @InjectRepository(Post)
        private readonly postRepository: Repository<Post>,

        private readonly activityLogsService: ActivityLogsService,
        private readonly notificationsService: NotificationsService,
    ) {}

    private async findReactionWithAccess(
        id: string,
        userId: string,
        userRole: UserRole,
        ) {
        const reaction = await this.reactionRepository.findOne({
            where: { id },
        });

        if (!reaction) {
            throw new NotFoundException('Reaction not found');
        }

        await this.findPublicPost(reaction.postId);

        const isOwner = reaction.userId === userId;
        const isSuperAdmin = userRole === UserRole.SUPER_ADMIN;

        if (!isOwner && !isSuperAdmin) {
            throw new ForbiddenException(
            'You are not allowed to manage this reaction',
            );
        }

        return reaction;
    }


    async createReaction(
        userId: string,
        dto: CreateReactionDto,
        ) {
        // Check whether post exists
        const post = await this.postRepository.findOne({
            where: { id: dto.postId },
        });
        if (!post) {
            throw new NotFoundException('Post not found');
        }

        await this.findPublicPost(dto.postId);

        // Check whether this user already reacted to this post
        const existingReaction = await this.reactionRepository.findOne({
            where: {
            postId: dto.postId,
            userId,
            },
        });

        if (existingReaction) {
            throw new ConflictException(
            'You have already reacted to this post. Update your existing reaction instead.',
            );
        }

        const reaction = this.reactionRepository.create({
            postId: dto.postId,
            userId,
            type: dto.type,
        });

        const savedReaction = await this.reactionRepository.save(reaction);
        if (post.userId) {
        await this.notificationsService.createSafely({
            recipientId: post.userId,
            actorId: userId,
            type: NotificationType.POST_REACTION,
            postId: post.id,
        });
        }

        await this.activityLogsService.createSafely({
            userId,
            action: 'REACTION_ADDED',
            entityType: 'Reaction',
            entityId: savedReaction.id,
            details: {
                postId: savedReaction.postId,
                reactionType: savedReaction.type,
            },
        });

        return {
            message: 'Reaction added successfully',
            data: savedReaction,
        };
    }


    async getAllReactions(
    postId: string,
    page = 1,
    limit = 10,
    ) {
    await this.findPublicPost(postId);

    page = Number.isSafeInteger(page)
        ? Math.max(1, page)
        : 1;

    limit = Number.isSafeInteger(limit)
        ? Math.min(50, Math.max(1, limit))
        : 10;

    const [reactions, total] =
        await this.reactionRepository.findAndCount({
        where: { postId },

        relations: {
            user: {
            profile: true,
            },
        },

        select: {
            id: true,
            postId: true,
            userId: true,
            type: true,
            createdAt: true,

            user: {
            id: true,
            firstName: true,
            lastName: true,
            profile: {
                userId: true,
                avatarUrl: true,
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

    const data = reactions.map((reaction) => ({
        id: reaction.id,
        postId: reaction.postId,
        userId: reaction.userId,
        type: reaction.type,
        createdAt: reaction.createdAt,

        user: {
        id: reaction.user.id,
        firstName: reaction.user.firstName,
        lastName: reaction.user.lastName,
        avatarUrl:
            reaction.user.profile?.avatarUrl ?? null,
        },
    }));

    return {
        message: 'Reactions fetched successfully',
        data,
        pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        },
    };
    }


    async getReactionById(id: string) {
        const reaction = await this.reactionRepository.findOne({
            where: { id },
        });

        if (!reaction) {
            throw new NotFoundException('Reaction not found');
        }

        await this.findPublicPost(reaction.postId);

        return {
            message: 'Reaction fetched successfully',
            data: reaction,
        };
    }    


    async updateReaction(
        id: string,
        userId: string,
        userRole: UserRole,
        dto: UpdateReactionDto,
        ) {
        const reaction = await this.findReactionWithAccess(
            id,
            userId,
            userRole,
        );

        Object.assign(reaction, dto);

        const updatedReaction =
            await this.reactionRepository.save(reaction);

        
        await this.activityLogsService.createSafely({
            userId: userId,
            action: 'REACTION_CHANGED',
            entityType: 'Reaction',
            entityId: reaction.id,
            details: {
                postId: reaction.postId,
                newType: reaction.type,
            },
        });


        return {
            message: 'Reaction updated successfully',
            data: updatedReaction,
        };
    }


    async deleteReaction(
        id: string,
        userId: string,
        userRole: UserRole,
        ) {
        const reaction = await this.findReactionWithAccess(
            id,
            userId,
            userRole,
        );

        await this.reactionRepository.remove(reaction);

        await this.activityLogsService.createSafely({
            userId: userId,
            action: 'REACTION_REMOVED',
            entityType: 'Reaction',
            entityId: reaction.id,
            details: {
                postId: reaction.postId,
                reactionType: reaction.type,
            },
        });

        return {
            message: 'Reaction removed successfully',
        };
    }


    private async findPublicPost(postId: string) {
    const post = await this.postRepository.findOne({
        where: {
        id: postId,
        visibility: 'public',
        user: {
            status: UserStatus.ACTIVE,
        },
        },
    });

    if (!post) {
        throw new NotFoundException('Post not found');
    }

    return post;
    }


    async setReaction(
    postId: string,
    userId: string,
    dto: SetReactionDto,
    ) {
    await this.findPublicPost(postId);

    const existingReaction =
        await this.reactionRepository.findOneBy({
        postId,
        userId,
        });

    if (existingReaction?.type !== dto.type) {
        await this.reactionRepository.upsert(
        {
            postId,
            userId,
            type: dto.type,
        },
        ['postId', 'userId'],
        );

        const savedReaction =
        await this.reactionRepository.findOneBy({
            postId,
            userId,
        });

        if (savedReaction) {
        await this.activityLogsService.createSafely({
            userId,
            action: existingReaction
            ? 'REACTION_CHANGED'
            : 'REACTION_ADDED',

            entityType: 'Reaction',
            entityId: savedReaction.id,

            details: {
            postId,
            oldType: existingReaction?.type ?? null,
            newType: savedReaction.type,
            },
        });
        }
    }

    return {
        message: 'Reaction saved successfully',
        data: await this.getReactionSummary(
        postId,
        userId,
        ),
    };
    }


    async removeMyReaction(
    postId: string,
    userId: string,
    ) {
    await this.findPublicPost(postId);

    const reaction =
        await this.reactionRepository.findOneBy({
        postId,
        userId,
        });

    if (reaction) {
        const result =
        await this.reactionRepository.delete({
            postId,
            userId,
        });

        if (result.affected) {
        await this.activityLogsService.createSafely({
            userId,
            action: 'REACTION_REMOVED',
            entityType: 'Reaction',
            entityId: reaction.id,

            details: {
            postId,
            reactionType: reaction.type,
            },
        });
        }
    }

    return {
        message: 'Reaction removed successfully',
        data: await this.getReactionSummary(
        postId,
        userId,
        ),
    };
    }


    private async getReactionSummary(
    postId: string,
    userId: string,
    ) {
    const result = await this.reactionRepository
        .createQueryBuilder('reaction')
        .select('reaction.type', 'type')
        .addSelect('COUNT(*)', 'count')
        .where('reaction.postId = :postId', { postId })
        .groupBy('reaction.type')
        .getRawMany<{
        type: ReactionType;
        count: string;
        }>();

    const reactionCounts: Record<ReactionType, number> = {
        [ReactionType.LIKE]: 0,
        [ReactionType.LOVE]: 0,
        [ReactionType.HAHA]: 0,
        [ReactionType.WOW]: 0,
        [ReactionType.SAD]: 0,
        [ReactionType.ANGRY]: 0,
    };

    for (const item of result) {
        reactionCounts[item.type] = Number(item.count);
    }

    const reactionCount = Object.values(
        reactionCounts,
    ).reduce((total, count) => total + count, 0);

    const myReaction =
        await this.reactionRepository.findOneBy({
        postId,
        userId,
        });

    return {
        postId,
        reactionCount,
        reactionCounts,
        myReaction: myReaction?.type ?? null,
    };
    }
}
