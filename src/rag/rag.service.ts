import {
  Injectable,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ChatOllama } from '@langchain/ollama';
import { Embeddings } from '@langchain/core/embeddings';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { StringOutputParser } from '@langchain/core/output_parsers';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { Document } from '@langchain/core/documents';
// 正确写法
import { MemoryVectorStore } from '@langchain/classic/vectorstores/memory';
import { config } from '../config';

class OllamaCompatEmbeddings extends Embeddings {
  constructor(
    private readonly model: string,
    private readonly baseUrl: string,
    private readonly requestTimeoutMs: number,
  ) {
    super({ maxConcurrency: 1 });
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map((text) => this.embedOne(text)));
  }

  async embedQuery(text: string): Promise<number[]> {
    return this.embedOne(text);
  }

  private async embedOne(text: string): Promise<number[]> {
    const response = await fetch(`${this.baseUrl}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.requestTimeoutMs),
      body: JSON.stringify({
        model: this.model,
        prompt: String(text),
      }),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `Ollama embeddings request failed: ${response.status} ${message}`,
      );
    }

    const data = (await response.json()) as { embedding?: number[] };

    if (!Array.isArray(data.embedding)) {
      throw new Error('Ollama embeddings response is missing embedding data');
    }

    return data.embedding;
  }
}

@Injectable()
export class RagService {
  private llm = new ChatOllama({
    model: config.ollama.chatModel,
    baseUrl: config.ollama.baseUrl,
    temperature: 0.1, // RAG 场景用低温度，让回答更准确
    numCtx: config.ollama.numCtx,
    numPredict: config.ollama.numPredict,
    keepAlive: config.ollama.keepAlive,
    streaming: config.ollama.stream,
    think: config.ollama.think,
  });

  //OllamaEmbeddings把文本转成向量
  private embeddings = new OllamaCompatEmbeddings(
    config.ollama.embedModel,
    config.ollama.baseUrl,
    config.ollama.requestTimeoutMs,
  );

  //内存向量，不用部署，生产换成chroma
  private vectorStore: MemoryVectorStore | null = null;
  private docCount = 0;

  private getTimeoutSignal() {
    return AbortSignal.timeout(config.ollama.requestTimeoutMs);
  }

  private handleOllamaError(error: unknown): never {
    if (
      error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError')
    ) {
      throw new RequestTimeoutException(
        `Ollama 响应超时（>${config.ollama.requestTimeoutMs}ms）`,
      );
    }

    throw new ServiceUnavailableException('Ollama 当前不可用，请稍后重试');
  }

  //1.加载文档，存到向量库
  async loadDocuments(
    documents: { id: string; content: string; source?: string }[],
  ) {
    // 文本分块器：把长文档切成小块
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 500, // 每块最大 500 字符
      chunkOverlap: 50, // 相邻块重叠 50 字符，防止语义被切断
      separators: ['\n\n', '\n', '。', '！', '？', ' ', ''],
    });

    const allDocs: Document[] = [];

    for (const doc of documents) {
      // createDocuments 把文本切成多个 Document 对象
      const chunks = await splitter.createDocuments(
        [doc.content],
        [{ source: doc.source || doc.id, docId: doc.id }],
      );
      allDocs.push(...chunks);
      //创建内存向量库，并且存进去
      this.vectorStore = await MemoryVectorStore.fromDocuments(
        allDocs,
        this.embeddings,
      );
      this.docCount = documents.length;
      return {
        success: true,
        originalDocs: documents.length,
        totalChunks: allDocs.length,
        message: `成功加载 ${documents.length} 篇文档，共切成 ${allDocs.length} 个块`,
      };
    }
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
    if (!this.vectorStore) {
      return { error: '请先调用 /rag/load 加载文档' }
    }

    try {
      // Step 1：检索最相关的文档块
      const retrieved = await this.vectorStore.similaritySearchWithScore(
        question,
        topK,
      )

      if (retrieved.length === 0) {
        return {
          question,
          answer: '知识库中没有找到相关内容',
          sources: [],
        }
      }

      // Step 2：把检索到的文档拼成 context 字符串
      const context = retrieved
        .map(([doc], i) => `[${i + 1}] ${doc.pageContent}`)
        .join('\n\n')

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
      ])

      // Step 4：调用模型生成回答
      const chain = prompt.pipe(this.llm).pipe(new StringOutputParser())
      const answer = await chain.invoke(
        { context, question },
        { signal: this.getTimeoutSignal() },
      )

      return {
        question,
        answer,
        sources: retrieved.map(([doc, score]) => ({
          content: doc.pageContent,
          source: doc.metadata.source,
          score: parseFloat(score.toFixed(4)),
        })),
      }
    } catch (error) {
      this.handleOllamaError(error);
    }
  }

}
