import {
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { SearchService } from './search.service';
import { SearchQueryDto } from './dtos/search-query.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';

@Controller('search')
@UseGuards(JwtAuthGuard)
export class SearchController {
  constructor(
    private readonly searchService: SearchService,
  ) {}

  // GET /search?q=React&type=all&page=1&limit=10
  @Get()
  search(
    @Req() req: any,
    @Query() dto: SearchQueryDto,
  ) {
    return this.searchService.search(
      req.user.id,
      dto,
    );
  }
}