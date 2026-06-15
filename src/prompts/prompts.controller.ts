import { Body, Controller, Post } from '@nestjs/common';
import { PromptsService } from './prompts.service';
@Controller('prompts')
export class PromptsController {
  constructor(private readonly promptsService: PromptsService) {}

  @Post('/translate')
  //多例，最常用
  translate(@Body() body: { text: string; lang: string }) {
    return this.promptsService.translate(body.text, body.lang);
  }

  @Post('/maxcontent')
  //单例调用
  maxcontent(
    @Body() body: { content?: string; contet?: string; maxnum: number },
  ) {
    return this.promptsService.maxcontent(
      body.content ?? body.contet ?? '',
      body.maxnum,
    );
  }

  // POST /prompts/classify → 情感分类（Few-Shot）
  @Post('classify')
  classify(@Body() body: { text: string }) {
    return this.promptsService.classifyText(body.text);
  }

  @Post('code-review')
  codeReview(@Body() body: { code: string; language: string }) {
    return this.promptsService.codeReview(body.code, body.language)
  }
}
