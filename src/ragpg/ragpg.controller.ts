import { Controller, Post, Get, Delete, Body } from '@nestjs/common';
import { RagpgService } from './ragpg.service';

@Controller('ragpg')
export class RagpgController {
  constructor(private readonly ragpgService: RagpgService) {}

  // POST /rag/load → 加载文档到知识库
  @Post('load')
  loadDocuments(
    @Body()
    body: {
      documents: { id: string; content: string; source?: string }[];
    },
  ) {
    return this.ragpgService.loadDocuments(body.documents);
  }

  // POST /rag/search → 纯向量检索（不过大模型）
  @Post('search')
  search(@Body() body: { query: string; topK?: number }) {
    return this.ragpgService.search(body.query, body.topK);
  }

  // POST /rag/query → 完整 RAG 问答
  @Post('query')
  query(@Body() body: { question: string; topK?: number }) {
    return this.ragpgService.query(body.question, body.topK);
  }
}
