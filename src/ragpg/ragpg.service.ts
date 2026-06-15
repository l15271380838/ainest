import { Injectable } from '@nestjs/common';
import { ChatOllama, OllamaEmbeddings } from '@langchain/ollama';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { StringOutputParser } from '@langchain/core/output_parsers';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { Document } from '@langchain/core/documents';
// 正确写法
import { MemoryVectorStore } from '@langchain/classic/vectorstores/memory';
import {
  PGVectorStore,
  DistanceStrategy,
} from '@langchain/community/vectorstores/pgvector';
import { config } from '../config';
import { Pool } from 'pg';

@Injectable()
export class RagpgService {
  private llm = new ChatOllama({
    model: config.ollama.chatModel,
    baseUrl: config.ollama.baseUrl,
    temperature: 0.1, // RAG 场景用低温度，让回答更准确
    think: false,
    numPredict: 1024,
  });
  private pool = new Pool({ connectionString: process.env.DATABASE_URL });
  // 对应自定义的 knowledge_chunks 表
  private pgVectorConfig = {
    pool: this.pool,
    dimensions: 1024,
    tableName: 'knowledge_chunks', // 自定义表名
    columns: {
      idColumnName: 'id',
      vectorColumnName: 'embedding', // vector(1024) 字段
      contentColumnName: 'content',
      metadataColumnName: 'cmetadata',
    },
    distanceStrategy: 'cosine' as DistanceStrategy,
  };
  //OllamaEmbeddings把文本转成向量
  private embeddings = new OllamaEmbeddings({
    model: config.ollama.embedModel,
    baseUrl: config.ollama.baseUrl,
  });

  //内存向量，不用部署，生产换成chroma
  private vectorStore: MemoryVectorStore | null = null;
  private docCount = 0;

  //1.加载文档，存到向量库
  // 加载文档，支持按 category 分类存储
  async loadDocuments(
    documents: { id: string; content: string; source?: string }[],
    category = 'general',
  ) {
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 500,
      chunkOverlap: 50,
    });

    const allDocs: Document[] = [];
    for (const doc of documents) {
      const chunks = await splitter.createDocuments(
        [doc.content],
        [
          {
            source: doc.source || doc.id,
            docId: doc.id,
            category, // 业务分类存入 metadata
          },
        ],
      );
      allDocs.push(...chunks);
    }

    // 向量化并存入 PostgreSQL（mxbai-embed-large 生成 1024 维向量）
    await PGVectorStore.fromDocuments(
      allDocs,
      this.embeddings,
      this.pgVectorConfig,
    );

    return {
      success: true,
      totalChunks: allDocs.length,
      embedding_model: 'mxbai-embed-large',
      dimensions: 1024,
    };
  }

  //2.拿到用户输入的内容，去库里匹配文本
  async search(query: string, topK = 3) {
    if (!this.vectorStore) {
      return { error: '请先调用 /rag/load 加载文档' };
    }

    // ✅ 正确：第一个参数是字符串 query，第二个是数字 topK
    const results = await this.vectorStore.similaritySearchWithScore(
      query,
      topK,
    );

    return {
      query,
      results: results.map(([doc, score]) => ({
        content: doc.pageContent,
        source: doc.metadata.source,
        score: parseFloat(score.toFixed(4)),
      })),
    };
  }

  //3.用户输入加上知识库匹配到的东西，一起穿给大模型
  async query(question: string, topK = 3) {
    const vectorStore = await PGVectorStore.initialize(
      this.embeddings,
      this.pgVectorConfig,
    );

    // similaritySearchWithScore 调用方式和 MemoryVectorStore 完全一样
    const retrieved = await vectorStore.similaritySearchWithScore(question, topK);

    // if (!this.vectorStore) {
    //   return { error: '请先调用 /rag/load 加载文档' };
    // }

    // // Step 1：检索最相关的文档块
    // const retrieved = await this.vectorStore.similaritySearchWithScore(
    //   question,
    //   topK,
    // );

    if (retrieved.length === 0) {
      return {
        question,
        answer: '知识库中没有找到相关内容',
        sources: [],
      };
    }

    // Step 2：把检索到的文档拼成 context 字符串
    const context = retrieved
      .map(([doc], i) => `[${i + 1}] ${doc.pageContent}`)
      .join('\n\n');

    // Step 3：构建 RAG Prompt
    const prompt = ChatPromptTemplate.fromMessages([
      [
        'system',
        `你是知识库问答助手，严格基于以下参考资料回答问题。

规则：
1. 只根据参考资料内容回答，不要使用资料外的知识
2. 如果资料中没有相关信息，回答"知识库中暂无相关内容"
3. 回答简洁准确，使用中文
4. 可以说明答案来自第几条参考资料

参考资料：
{context}`,
      ],
      ['human', '{question}'],
    ]);

    // Step 4：调用模型生成回答
    const chain = prompt.pipe(this.llm).pipe(new StringOutputParser());
    const answer = await chain.invoke({ context, question });

    return {
      question,
      answer,
      sources: retrieved.map(([doc, score]) => ({
        content: doc.pageContent,
        source: doc.metadata.source,
        score: parseFloat(score.toFixed(4)),
      })),
    };
  }
}
