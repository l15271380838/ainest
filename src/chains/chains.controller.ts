import { Controller, Post, Body, Res } from '@nestjs/common';
import { ChainsService } from './chains.service';
@Controller('chains')
export class ChainsController {
  constructor(private readonly chainsService: ChainsService) {}

  @Post('polishArticle')
  basicChat(@Body() body: { text: string }) {
    return this.chainsService.polishArticle(body.text);
  }

  @Post('shunxulian')
  shunxulian(@Body() body: { text: string }) {
    return this.chainsService.shunxulian(body.text);
  }
}
