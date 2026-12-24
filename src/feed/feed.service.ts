import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Post } from 'src/posts/entities/post.entity';
import { UserStatus } from 'src/users/enums/user-status.enum';
import { ReactionType } from 'src/reactions/enums/reaction-type.enum';
import { GetFeedDto } from './dtos/get-feed.dto';

@Injectable()
export class FeedService {
  constructor(
    @InjectRepository(Post)
    private readonly postRepository: Repository<Post>,
  ) {}

    async getFeed(userId: string, dto: GetFeedDto) {
    const {
        page = 1,
        limit = 10,
        source = 'all',
        type = 'all',
        topic,
        search,
    } = dto;

    const offset = (page - 1) * limit;

    const [result] = await this.postRepository.query(
        `
        WITH feed_items AS (

        SELECT
            p.id,
            p."userId",
            'POST' AS type,
            p.title,
            p.content,
            p."postType",
            p.topic,
            p.chapter,
            p.lesson,
            p."thumbnailUrl",
            NULL::text AS status,
            p."createdAt"
        FROM posts p
        WHERE p.visibility = 'public'
            AND p."deletedAt" IS NULL

        UNION ALL

        SELECT
            lr.id,
            lr."userId",
            'LEARNING_REQUEST' AS type,
            lr.topic AS title,
            lr.description AS content,
            NULL::text AS "postType",
            lr.topic,
            lr.chapter,
            lr.lesson,
            NULL::text AS "thumbnailUrl",
            lr.status::text AS status,
            lr."createdAt"
        FROM learning_requests lr
        WHERE lr."isPublic" = true

        ),

        filtered_feed AS (

        SELECT
            fi.*,
            u."firstName",
            u."lastName",
            pr."avatarUrl",

            EXISTS (
            SELECT 1
            FROM follows f
            WHERE f."followerId" = $1
                AND f."followingId" = fi."userId"
            ) AS "isFollowing"

        FROM feed_items fi

        INNER JOIN users u
            ON u.id = fi."userId"

        LEFT JOIN profiles pr
            ON pr."userId" = u.id

        WHERE u.status = $6

            AND (
            $2::text = 'all'
            OR EXISTS (
                SELECT 1
                FROM follows f
                WHERE f."followerId" = $1
                AND f."followingId" = fi."userId"
            )
            )

            AND (
            $3::text = 'all'
            OR ($3 = 'post' AND fi.type = 'POST')
            OR ($3 = 'request' AND fi.type = 'LEARNING_REQUEST')
            )

            AND (
            $4::text IS NULL
            OR LOWER(fi.topic) = LOWER($4)
            )

            AND (
            $5::text IS NULL
            OR fi.title ILIKE $5
            OR fi.content ILIKE $5
            OR fi.topic ILIKE $5
            OR fi.chapter ILIKE $5
            OR fi.lesson ILIKE $5
            OR CONCAT(u."firstName", ' ', u."lastName") ILIKE $5
            )

        ),

        paginated_feed AS (

        SELECT *
        FROM filtered_feed

        ORDER BY
            "createdAt" DESC,
            id DESC,
            type DESC

        LIMIT $7
        OFFSET $8

        ),

        feed_details AS (

        SELECT
            pf.id,
            pf.type,
            pf.title,
            pf.content,
            pf.topic,
            pf.chapter,
            pf.lesson,
            pf."postType",
            pf."thumbnailUrl",
            pf.status,
            pf."createdAt",

            JSONB_BUILD_OBJECT(
            'id', pf."userId",
            'firstName', pf."firstName",
            'lastName', pf."lastName",
            'avatarUrl', pf."avatarUrl",
            'isFollowing', pf."isFollowing"
            ) AS author,

            (pf."userId" = $1) AS "isOwner",

            CASE WHEN pf.type = 'POST' THEN (

            SELECT COUNT(*)::int
            FROM comments c
            WHERE c."postId" = pf.id

            ) END AS "commentCount",

            CASE WHEN pf.type = 'POST' THEN (

            SELECT r.type
            FROM reactions r
            WHERE r."postId" = pf.id
                AND r."userId" = $1

            ) END AS "myReaction",

            CASE WHEN pf.type = 'POST' THEN (

            SELECT JSONB_OBJECT_AGG(
                grouped.type,
                grouped.total
            )
            FROM (
                SELECT
                r.type::text AS type,
                COUNT(*)::int AS total
                FROM reactions r
                WHERE r."postId" = pf.id
                GROUP BY r.type
            ) grouped

            ) END AS "reactionCounts",

            CASE WHEN pf.type = 'POST' THEN (

            SELECT COALESCE(
                JSONB_AGG(
                JSONB_BUILD_OBJECT(
                    'id', pm.id,
                    'mediaType', pm."mediaType",
                    'fileUrl', pm."fileUrl",
                    'fileName', pm."fileName",
                    'sortOrder', pm."sortOrder"
                )
                ORDER BY pm."sortOrder", pm.id
                ),
                '[]'::jsonb
            )
            FROM post_media pm
            WHERE pm."postId" = pf.id

            ) END AS media

        FROM paginated_feed pf

        )

        SELECT
        (
            SELECT COUNT(*)
            FROM filtered_feed
        ) AS total,

        COALESCE(
            (
            SELECT JSONB_AGG(
                TO_JSONB(fd)
                ORDER BY
                fd."createdAt" DESC,
                fd.id DESC,
                fd.type DESC
            )
            FROM feed_details fd
            ),
            '[]'::jsonb
        ) AS data
        `,
        [
        userId,
        source,
        type,
        topic?.trim() || null,
        search?.trim()
            ? `%${search.trim()}%`
            : null,
        UserStatus.ACTIVE,
        limit,
        offset,
        ],
    );

    const total = Number(result.total);

    const data = result.data.map((item: any) => {
        if (item.type === 'LEARNING_REQUEST') {
        return {
            id: item.id,
            type: item.type,
            title: item.title,
            content: item.content,
            topic: item.topic,
            chapter: item.chapter,
            lesson: item.lesson,
            status: item.status,
            author: item.author,
            createdAt: item.createdAt,
            isOwner: item.isOwner,
        };
        }

        const reactionCounts: Record<string, number> = {
        [ReactionType.LIKE]: 0,
        [ReactionType.LOVE]: 0,
        [ReactionType.HAHA]: 0,
        [ReactionType.WOW]: 0,
        [ReactionType.SAD]: 0,
        [ReactionType.ANGRY]: 0,
        ...item.reactionCounts,
        };

        const reactionCount = Object.values(
        reactionCounts,
        ).reduce((total, count) => total + count, 0);

        return {
        ...item,
        reactionCounts,
        reactionCount,
        };
    });

    return {
        message: 'Feed fetched successfully',
        data,
        pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        },
    };
    }


    async getTopCreators() {
    const creators = await this.postRepository.query(
        `
        SELECT
        u.id,
        u."firstName",
        u."lastName",
        pr."avatarUrl",

        COUNT(r.id)::int AS "totalReactions"

        FROM users u

        INNER JOIN posts p
        ON p."userId" = u.id

        INNER JOIN reactions r
        ON r."postId" = p.id

        LEFT JOIN profiles pr
        ON pr."userId" = u.id

        WHERE p."deletedAt" IS NULL
        AND p.visibility = 'public'
        AND u.status = $1

        GROUP BY
        u.id,
        u."firstName",
        u."lastName",
        pr."avatarUrl"

        ORDER BY
        "totalReactions" DESC,
        u.id ASC

        LIMIT 5
        `,
        [UserStatus.ACTIVE],
    );

    const data = creators.map((creator, index) => ({
        rank: index + 1,
        ...creator,
    }));

    return {
        message: 'Top creators fetched successfully',
        data,
    };
    }

    async getRecentFollowing(userId: string) {
    const data = await this.postRepository.query(
        `
        SELECT
        u.id,
        u."firstName",
        u."lastName",
        pr."avatarUrl",

        MAX(p."createdAt") AS "lastPostedAt"

        FROM follows f

        INNER JOIN users u
        ON u.id = f."followingId"

        INNER JOIN posts p
        ON p."userId" = u.id

        LEFT JOIN profiles pr
        ON pr."userId" = u.id

        WHERE f."followerId" = $1
        AND p."deletedAt" IS NULL
        AND p.visibility = 'public'
        AND p."createdAt" >= NOW() - INTERVAL '24 hours'
        AND p."createdAt" <= NOW()
        AND u.status = $2

        GROUP BY
        u.id,
        u."firstName",
        u."lastName",
        pr."avatarUrl"

        ORDER BY
        "lastPostedAt" DESC,
        u.id ASC

        LIMIT 5
        `,
        [userId, UserStatus.ACTIVE],
    );

    return {
        message: 'Recent following fetched successfully',
        data,
    };
    }


}