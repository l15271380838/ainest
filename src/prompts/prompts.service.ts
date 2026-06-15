import {
  BadRequestException,
  Injectable,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ChatOllama } from '@langchain/ollama';
import {
  ChatPromptTemplate,
  PromptTemplate,
  FewShotPromptTemplate,
} from '@langchain/core/prompts';
import { StringOutputParser } from '@langchain/core/output_parsers';
import { config } from '../config';

@Injectable()
export class PromptsService {
  private llm = new ChatOllama({
    model: config.ollama.chatModel,
    baseUrl: config.ollama.baseUrl,
    temperature: config.ollama.temperature,
    numCtx: config.ollama.numCtx,
    numPredict: config.ollama.numPredict,
    keepAlive: config.ollama.keepAlive,
    streaming: config.ollama.stream,
    think: config.ollama.think,
  });

  private async runChain<TInput>(
    chain: {
      invoke(
        input: TInput,
        options?: { signal?: AbortSignal },
      ): Promise<string>;
    },
    input: TInput,
  ) {
    try {
      return await chain.invoke(input, {
        signal: AbortSignal.timeout(config.ollama.requestTimeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new RequestTimeoutException(
          `Ollama 响应超时（>${config.ollama.requestTimeoutMs}ms）`,
        );
      }

      throw new ServiceUnavailableException('Ollama 当前不可用，请稍后重试');
    }
  }

  async translate(text: string, targelang: string) {
    if (!text?.trim() || !targelang?.trim()) {
      throw new BadRequestException('text 和 lang 不能为空');
    }

    const prompts = ChatPromptTemplate.fromMessages([
      ['system', '专业翻译，不加任何其他，只输出结果'],
      ['human', '请把内容{text}翻译成{targelang}'],
    ]);
    const chain = prompts.pipe(this.llm).pipe(new StringOutputParser());
    const question = await this.runChain(chain, { text, targelang });
    return { text, targelang, question };
  }

  async maxcontent(content: string, maxnum: number) {
    if (!content?.trim()) {
      throw new BadRequestException('content 不能为空');
    }
    if (!Number.isFinite(maxnum) || maxnum <= 0) {
      throw new BadRequestException('maxnum 必须是大于 0 的数字');
    }

    const prompts = PromptTemplate.fromTemplate(
      '请用不超过{maxnum}个字总结以下内容，只输出总结，不要其他内容：{content}',
    );
    const chain = prompts.pipe(this.llm).pipe(new StringOutputParser());
    const result = await this.runChain(chain, { content, maxnum });
    return { content, maxnum, result };
  }

  async classifyText(text: string) {
    // 示例数组：展示正确的输入输出格式
    const examples = [
      { input: '这个产品太棒了！', output: '正面' },
      { input: '完全不值这个价格', output: '负面' },
      { input: '还可以吧，普通', output: '中性' },
      { input: '强烈推荐！超出预期', output: '正面' },
      { input: '很失望，不会再买了', output: '负面' },
    ];
    // 单个示例的格式模板
    const examplePrompt = PromptTemplate.fromTemplate(
      '输入：{input}\n输出：{output}',
    );
    // FewShotPromptTemplate 把示例和真实问题组合在一起
    const fewShotPrompt = new FewShotPromptTemplate({
      examples,
      examplePrompt,
      prefix:
        '你是情感分类专家，分析文本情感，只输出：正面、负面、中性之一。\n\n以下是示例：',
      suffix: '输入：{input}\n输出：',
      inputVariables: ['input'],
    });
    // FewShotPromptTemplate 最终格式化成一个字符串
    // 然后作为 human 消息发给模型
    const formattedPrompt = await fewShotPrompt.format({ input: text });
    const response = await this.llm.invoke(formattedPrompt);

    return {
      text,
      sentiment: response.content,
    };
  }

  // ── 代码审查：复杂 System Prompt 示例──────────────────
  async codeReview(code: string, language: string) {
    const prompt = ChatPromptTemplate.fromMessages([
      [
        'system',
        `你是资深{language}开发工程师，负责代码审查。
  审查维度：代码规范 / 潜在 Bug / 性能问题 / 改进建议
  输出格式：总体评分（1-10分）+ 具体问题列表 + 改进代码片段`,
      ],
      [
        'human',
        '请审查以下{language}代码：\n\n\`\`\`{language}\n{code}\n\`\`\`',
      ],
    ]);

    const chain = prompt.pipe(this.llm).pipe(new StringOutputParser());
    const result = await chain.invoke({ code, language });

    return { language, code, review: result };
  }
}
