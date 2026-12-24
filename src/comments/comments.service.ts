import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

import { Comment } from './entities/comment.entity';
import { Post } from '../posts/entities/post.entity';

import { CreateCommentDto } from './dtos/create-comment.dto';
import { UpdateCommentDto } from './dtos/update-comment.dto';

import { UserRole } from '../users/enums/user-role.enum';
import { ActivityLogsService } from 'src/activity-logs/activity-logs.service';
import { UserStatus } from 'src/users/enums/user-status.enum';
import { NotificationsService } from 'src/notifications/notifications.service';
import { NotificationType } from 'src/notifications/enums/notification-type.enum';

@Injectable()
export class CommentsService 
{
    constructor(
    @InjectRepository(Comment)
    private readonly commentRepository: Repository<Comment>,

    @InjectRepository(Post)
    private readonly postRepository: Repository<Post>,

    private readonly activityLogsService: ActivityLogsService,
    private readonly notificationsService: NotificationsService,

    ) {}


    private async findCommentWithAccess(
        id: string,
        userId: string,
        userRole: UserRole,
    ) {
        const comment = await this.commentRepository.findOne({
            where: { id },
        });

        if (!comment) {
            throw new NotFoundException('Comment not found');
        }
        await this.findPublicPost(comment.postId);

        const isOwner = comment.userId === userId;
        const isSuperAdmin = userRole === UserRole.SUPER_ADMIN;

        if (!isOwner && !isSuperAdmin) {
            throw new ForbiddenException(
            'You are not allowed to access this comment',
            );
        }

        return comment;
    }


    async createComment(
    userId: string,
    dto: CreateCommentDto,
    ) {
    const post = await this.postRepository.findOne({
        where: {
        id: dto.postId,
        },
    });

    if (!post) {
        throw new NotFoundException('Post not found');
    }

    // Keep your existing post visibility/access checks here.

    let parentComment: Comment | null = null;

    // Validate parent comment for a reply
    if (dto.parentCommentId) {
        parentComment = await this.commentRepository.findOne({
        where: {
            id: dto.parentCommentId,
        },
        });

        if (!parentComment) {
        throw new NotFoundException(
            'Parent comment not found',
        );
        }

        if (parentComment.postId !== dto.postId) {
        throw new BadRequestException(
            'Parent comment must belong to the same post',
        );
        }
    }

    const comment = this.commentRepository.create({
        postId: dto.postId,
        userId,
        parentCommentId: dto.parentCommentId ?? null,
        content: dto.content,
    });

    const savedComment =
        await this.commentRepository.save(comment);

    // Generate notification
    if (parentComment) {
        // Reply: notify parent comment author
        await this.notificationsService.createSafely({
        recipientId: parentComment.userId,
        actorId: userId,
        type: NotificationType.COMMENT_REPLY,
        postId: savedComment.postId,
        commentId: savedComment.id,
        });
    } else {
        // Regular comment: notify post author
        await this.notificationsService.createSafely({
        recipientId: post.userId,
        actorId: userId,
        type: NotificationType.POST_COMMENT,
        postId: savedComment.postId,
        commentId: savedComment.id,
        });
    }

    // Record activity log
    await this.activityLogsService.createSafely({
        userId,
        action: 'COMMENT_CREATED',
        entityType: 'Comment',
        entityId: savedComment.id,

        details: {
        postId: savedComment.postId,
        parentCommentId: savedComment.parentCommentId,
        },
    });

    return {
        message: dto.parentCommentId
        ? 'Reply added successfully'
        : 'Comment added successfully',

        data: savedComment,
    };
    }


    async getAllComments(
    postId: string,
    userId: string,
    page = 1,
    limit = 10,
    ) {
    await this.findPublicPost(postId);

    return this.getCommentList(
        postId,
        userId,
        null,
        page,
        limit,
    );
    }


    async getCommentById(id: string) {
        const comment = await this.commentRepository.findOne({
            where: { id },
        });

        if (!comment) {
            throw new NotFoundException('Comment not found');
        }
        await this.findPublicPost(comment.postId);

        return {
            message: 'Comment fetched successfully',
            data: comment,
        };
    }


    async updateComment(
        id: string,
        userId: string,
        userRole: UserRole,
        dto: UpdateCommentDto,
    ) {
        const comment = await this.findCommentWithAccess(
            id,
            userId,
            userRole,
        );

        Object.assign(comment, dto);

        const updatedComment =
            await this.commentRepository.save(comment);

        await this.activityLogsService.createSafely({
        userId: userId,
        action: 'COMMENT_UPDATED',
        entityType: 'Comment',
        entityId: comment.id,
        details: {
            postId: comment.postId,
        },
        });


        return {
            message: 'Comment updated successfully',
            data: updatedComment,
        };
    }


    async deleteComment(
    id: string,
    userId: string,
    userRole: UserRole,
    ) {
    const comment = await this.findCommentWithAccess(
        id,
        userId,
        userRole,
    );

    const commentId = comment.id;
    const postId = comment.postId;

    await this.commentRepository.delete(commentId);

    await this.activityLogsService.createSafely({
        userId,
        action: 'COMMENT_DELETED',
        entityType: 'Comment',
        entityId: commentId,
        details: {
        postId,
        },
    });

    const commentCount =
        await this.commentRepository.countBy({ postId });

    return {
        message: 'Comment deleted successfully',
        commentCount,
    };
    }


    async getReplies(
    commentId: string,
    userId: string,
    page = 1,
    limit = 10,
    ) {
    const comment =
        await this.commentRepository.findOneBy({
        id: commentId,
        });

    if (!comment) {
        throw new NotFoundException('Comment not found');
    }

    await this.findPublicPost(comment.postId);

    return this.getCommentList(
        comment.postId,
        userId,
        commentId,
        page,
        limit,
    );
    }

    //Both root comments and replies have almost identical retrieval logic.
    //Rather than duplicating the same code, we will use one private method.
    private async getCommentList(
    postId: string,
    userId: string,
    parentCommentId: string | null,
    page = 1,
    limit = 10,
    ) {
    page = Number.isSafeInteger(page)
        ? Math.max(1, page)
        : 1;

    limit = Number.isSafeInteger(limit)
        ? Math.min(50, Math.max(1, limit))
        : 10;

    const order =
        parentCommentId === null ? 'DESC' : 'ASC';

    const [comments, total] =
        await this.commentRepository.findAndCount({
        where: {
            postId,
            parentCommentId:
            parentCommentId ?? IsNull(),
        },

        relations: {
            user: {
            profile: true,
            },
        },

        select: {
            id: true,
            postId: true,
            userId: true,
            parentCommentId: true,
            content: true,
            createdAt: true,
            updatedAt: true,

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
            createdAt: order,
            id: order,
        },
        });

    const commentIds = comments.map(
        (comment) => comment.id,
    );

    const replyCounts =
        await this.getReplyCounts(commentIds);

    const data = comments.map((comment) => ({
        id: comment.id,
        postId: comment.postId,
        parentCommentId: comment.parentCommentId,
        content: comment.content,

        author: {
        id: comment.user.id,
        firstName: comment.user.firstName,
        lastName: comment.user.lastName,
        avatarUrl:
            comment.user.profile?.avatarUrl ?? null,
        },

        isOwner: comment.userId === userId,
        replyCount: replyCounts.get(comment.id) ?? 0,

        createdAt: comment.createdAt,
        updatedAt: comment.updatedAt,
    }));

    return {
        message:
        parentCommentId === null
            ? 'Comments fetched successfully'
            : 'Replies fetched successfully',

        data,

        pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        },
    };
    }


    private async getReplyCounts(
    commentIds: string[],
    ) {
    const replyCounts = new Map<string, number>();

    if (commentIds.length === 0) {
        return replyCounts;
    }

    const result = await this.commentRepository
        .createQueryBuilder('comment')
        .select(
        'comment.parentCommentId',
        'parentCommentId',
        )
        .addSelect('COUNT(*)', 'count')
        .where(
        'comment.parentCommentId IN (:...commentIds)',
        { commentIds },
        )
        .groupBy('comment.parentCommentId')
        .getRawMany<{
        parentCommentId: string;
        count: string;
        }>();

    for (const item of result) {
        replyCounts.set(
        item.parentCommentId,
        Number(item.count),
        );
    }

    return replyCounts;
    }

    // method for Common post validation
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
}
