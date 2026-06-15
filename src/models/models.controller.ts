// src/models/models.controller.ts

import { Controller, Post, Body, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ModelsService } from './models.service';

@Controller('models')
export class ModelsController {
  constructor(private readonly modelsService: ModelsService) {}

  // POST /models/chat → 基础问答（等完整回答）
  @Post('chat')
  basicChat(@Body() body: { message: string }) {
    return this.modelsService.basicChat(body.message);
  }

  // POST /models/chat-system → 带 System Prompt 的问答
  @Post('chat-system')
  chatWithSystem(@Body() body: { system: string; message: string }) {
    return this.modelsService.chatWithSystem(body.system, body.message);
  }

  // POST /models/chat-stream → SSE 流式输出
  @Post('chat-stream')
  streamChat(@Body() body: { message: string }, @Res() res: Response) {
    return this.modelsService.streamChat(body.message, res);
  }

  // POST /models/chat-parser → 使用 pipe 链
  @Post('chat-parser')
  chatWithParser(@Body() body: { message: string }) {
    return this.modelsService.chatWithParser(body.message);
  }
}
