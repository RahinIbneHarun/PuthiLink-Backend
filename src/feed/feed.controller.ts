import {
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { FeedService } from './feed.service';
import { GetFeedDto } from './dtos/get-feed.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';

@Controller('feed')
@UseGuards(JwtAuthGuard, RolesGuard)
export class FeedController {
  constructor(
    private readonly feedService: FeedService,
  ) {}

  @Get()
  getFeed(
    @Req() req: any,
    @Query() dto: GetFeedDto,
  ) {
    return this.feedService.getFeed(
      req.user.id,
      dto,
    );
  }

  @Get('top-creators')
  getTopCreators() {
    return this.feedService.getTopCreators();
  }

  @Get('following/recent')
  getRecentFollowing(
    @Req() req: any,
  ) {
    return this.feedService.getRecentFollowing(
      req.user.id,
    );
  }
}