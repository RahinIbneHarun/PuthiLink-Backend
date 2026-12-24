import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';

import { User } from 'src/users/entities/user.entity';
import { UserStatus } from 'src/users/enums/user-status.enum';
import { Post } from 'src/posts/entities/post.entity';
import { Follow } from 'src/follows/entities/follow.entity';

import { LearningRequest } from 'src/learning-request/entities/learning-request.entity';
import { LearningRequestStatus } from 'src/learning-request/enums/learning-request-status.enum';

import { SearchQueryDto } from './dtos/search-query.dto';
import { SearchType } from './enums/search-type.enum';

@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Post)
    private readonly postRepository: Repository<Post>,

    @InjectRepository(LearningRequest)
    private readonly learningRequestRepository: Repository<LearningRequest>,

    @InjectRepository(Follow)
    private readonly followRepository: Repository<Follow>,

    private readonly dataSource: DataSource,
  ) {}

  // Main search method
  async search(userId: string, dto: SearchQueryDto) {
    const { q, type, page, limit } = dto;

    const pattern = `%${q.replace(/[!%_]/g, '!$&')}%`;

    const isAll = type === SearchType.ALL;

    const [people, posts, requests, topics] =
      await Promise.all([
        isAll || type === SearchType.PEOPLE
          ? this.searchPeople(userId, pattern, page, limit)
          : null,

        isAll || type === SearchType.POST
          ? this.searchPosts(pattern, page, limit)
          : null,

        isAll || type === SearchType.REQUEST
          ? this.searchLearningRequests(pattern, page, limit)
          : null,

        isAll || type === SearchType.TOPIC
          ? this.searchTopics(pattern, page, limit)
          : null,
      ]);

    return {
      message: 'Search results fetched successfully',
      data: {
        query: q,
        type,
        people,
        posts,
        requests,
        topics,
      },
    };
  }

  // Search people
  private async searchPeople(
    currentUserId: string,
    pattern: string,
    page: number,
    limit: number,
  ) {
    const [users, total] = await this.userRepository
      .createQueryBuilder('u')
      .leftJoin('u.profile', 'profile')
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
      })
      .andWhere(
        `(
          u.firstName ILIKE :pattern ESCAPE '!'
          OR u.lastName ILIKE :pattern ESCAPE '!'
          OR CONCAT(u.firstName, ' ', u.lastName)
            ILIKE :pattern ESCAPE '!'
        )`,
        { pattern },
      )
      .orderBy('u.firstName', 'ASC')
      .addOrderBy('u.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const userIds = users.map((user) => user.id);

    const follows = userIds.length
      ? await this.followRepository.find({
          where: {
            followerId: currentUserId,
            followingId: In(userIds),
          },
          select: {
            followingId: true,
          },
        })
      : [];

    const followingIds = new Set(
      follows.map((follow) => follow.followingId),
    );

    return {
      data: users.map((user) => ({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        avatarUrl: user.profile?.avatarUrl ?? null,
        bio: user.profile?.bio ?? null,
        isFollowing: followingIds.has(user.id),
      })),

      pagination: this.getPagination(total, page, limit),
    };
  }

  // Search posts
  private async searchPosts(
    pattern: string,
    page: number,
    limit: number,
  ) {
    const [posts, total] = await this.postRepository
      .createQueryBuilder('post')
      .innerJoin('post.user', 'author')
      .leftJoin('author.profile', 'profile')
      .select([
        'post.id',
        'post.userId',
        'post.title',
        'post.content',
        'post.postType',
        'post.topic',
        'post.chapter',
        'post.lesson',
        'post.thumbnailUrl',
        'post.createdAt',
        'author.id',
        'author.firstName',
        'author.lastName',
        'profile.userId',
        'profile.avatarUrl',
      ])
      .where('post.visibility = :visibility', {
        visibility: 'public',
      })
      .andWhere('post.deletedAt IS NULL')
      .andWhere('author.status = :status', {
        status: UserStatus.ACTIVE,
      })
      .andWhere(
        `(
          post.title ILIKE :pattern ESCAPE '!'
          OR post.content ILIKE :pattern ESCAPE '!'
          OR post.topic ILIKE :pattern ESCAPE '!'
          OR post.chapter ILIKE :pattern ESCAPE '!'
          OR post.lesson ILIKE :pattern ESCAPE '!'
        )`,
        { pattern },
      )
      .orderBy('post.createdAt', 'DESC')
      .addOrderBy('post.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: posts.map((post) => ({
        id: post.id,
        title: post.title,
        content: post.content,
        postType: post.postType,
        topic: post.topic,
        chapter: post.chapter,
        lesson: post.lesson,
        thumbnailUrl: post.thumbnailUrl,
        createdAt: post.createdAt,

        author: {
          id: post.user.id,
          firstName: post.user.firstName,
          lastName: post.user.lastName,
          avatarUrl: post.user.profile?.avatarUrl ?? null,
        },
      })),

      pagination: this.getPagination(total, page, limit),
    };
  }

  // Search learning requests
  private async searchLearningRequests(
    pattern: string,
    page: number,
    limit: number,
  ) {
    const [requests, total] =
      await this.learningRequestRepository
        .createQueryBuilder('request')
        .innerJoin('request.user', 'author')
        .leftJoin('author.profile', 'profile')
        .select([
          'request.id',
          'request.userId',
          'request.topic',
          'request.chapter',
          'request.lesson',
          'request.description',
          'request.status',
          'request.createdAt',
          'author.id',
          'author.firstName',
          'author.lastName',
          'profile.userId',
          'profile.avatarUrl',
        ])
        .where('author.status = :status', {
          status: UserStatus.ACTIVE,
        })
        .andWhere('request.status = :requestStatus', {
          requestStatus: LearningRequestStatus.PENDING,
        })
        .andWhere(
          `(
            request.topic ILIKE :pattern ESCAPE '!'
            OR request.chapter ILIKE :pattern ESCAPE '!'
            OR request.lesson ILIKE :pattern ESCAPE '!'
            OR request.description ILIKE :pattern ESCAPE '!'
          )`,
          { pattern },
        )
        .orderBy('request.createdAt', 'DESC')
        .addOrderBy('request.id', 'ASC')
        .skip((page - 1) * limit)
        .take(limit)
        .getManyAndCount();

    return {
      data: requests.map((request) => ({
        id: request.id,
        topic: request.topic,
        chapter: request.chapter,
        lesson: request.lesson,
        description: request.description,
        status: request.status,
        createdAt: request.createdAt,

        author: {
          id: request.user.id,
          firstName: request.user.firstName,
          lastName: request.user.lastName,
          avatarUrl:
            request.user.profile?.avatarUrl ?? null,
        },
      })),

      pagination: this.getPagination(total, page, limit),
    };
  }

  // Search unique topics from posts and learning requests
  private async searchTopics(
    pattern: string,
    page: number,
    limit: number,
  ) {
    const topicQuery = `
      SELECT p.topic
      FROM posts p
      INNER JOIN users u ON u.id = p."userId"
      WHERE p.visibility = 'public'
        AND p."deletedAt" IS NULL
        AND u.status = $2
        AND BTRIM(p.topic) ILIKE $1 ESCAPE '!'

      UNION ALL

      SELECT lr.topic
      FROM learning_requests lr
      INNER JOIN users u ON u.id = lr."userId"
      WHERE u.status = $2
        AND lr.status = $3
        AND BTRIM(lr.topic) ILIKE $1 ESCAPE '!'
    `;

    const groupedQuery = `
      SELECT
        MIN(BTRIM(topic)) AS topic,
        COUNT(*)::int AS "contentCount"
      FROM (${topicQuery}) AS combined_topics
      GROUP BY LOWER(BTRIM(topic))
    `;

    const params = [
      pattern,
      UserStatus.ACTIVE,
      LearningRequestStatus.PENDING,
    ];

    const [topics, countResult] = await Promise.all([
      this.dataSource.query(
        `
          ${groupedQuery}
          ORDER BY "contentCount" DESC, topic ASC
          LIMIT $4 OFFSET $5
        `,
        [
          ...params,
          limit,
          (page - 1) * limit,
        ],
      ),

      this.dataSource.query(
        `
          SELECT COUNT(*)::int AS total
          FROM (${groupedQuery}) AS grouped_topics
        `,
        params,
      ),
    ]);

    return {
      data: topics,

      pagination: this.getPagination(
        countResult[0].total,
        page,
        limit,
      ),
    };
  }

  // Reusable pagination response
  private getPagination(
    total: number,
    page: number,
    limit: number,
  ) {
    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}