import {
  Injectable,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ChatOllama } from '@langchain/ollama';
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  BaseMessage,
} from '@langchain/core/messages';
import { config } from '../config';

@Injectable()
export class MemoryService {
  private llm = new ChatOllama({
    model: config.ollama.chatModel,
    baseUrl: config.ollama.baseUrl,
    temperature: config.ollama.temperature,
    numCtx: Math.max(config.ollama.numCtx, 2048),
    numPredict: Math.max(config.ollama.numPredict, 128),
    keepAlive: config.ollama.keepAlive,
    streaming: config.ollama.stream,
    think: config.ollama.think,
  });
  private readonly maxContextChars = 3000;

  // 用 Map 存储所有会话的消息历史
  // key：sessionId（会话 ID）
  // value：消息数组（包含 System、Human、AI 消息）
  private sessions = new Map<string, BaseMessage[]>();

  // 系统提示词（每个会话共用）
  private systemMessage = new SystemMessage(
    [
      '你是一个能够严格依据当前会话上下文回答问题的智能助手。',
      '如果用户问“我是谁、我几岁、我月薪多少、我刚才说了什么”这类问题，必须优先根据会话历史作答。',
      '不要忽略历史，不要突然自我介绍，不要编造历史里不存在的信息。',
      '如果当前会话历史里确实没有答案，再明确告诉用户你不知道。',
    ].join(''),
  );

  // ── 初始化会话 ─────────────────────────────────────────
  private getOrCreateSession(sessionId: string): BaseMessage[] {
    if (!this.sessions.has(sessionId)) {
      // 新会话：初始化时加入系统消息
      this.sessions.set(sessionId, [this.systemMessage]);
    }
    return this.sessions.get(sessionId)!;
  }

  private getMessageRole(message: BaseMessage): string {
    if (message instanceof HumanMessage) {
      return '用户';
    }

    if (message instanceof AIMessage) {
      return '助手';
    }

    return '系统';
  }

  private buildConversationContext(history: BaseMessage[]): string {
    const contextMessages = history.filter(
      (message) => !(message instanceof SystemMessage),
    );
    const lines = contextMessages.map((message) => {
      const content = Array.isArray(message.content)
        ? JSON.stringify(message.content)
        : String(message.content);

      return `${this.getMessageRole(message)}: ${content}`;
    });

    const collected: string[] = [];
    let totalLength = 0;

    for (let index = lines.length - 1; index >= 0; index -= 1) {
      const line = lines[index];
      const nextLength = totalLength + line.length + 1;

      if (collected.length > 0 && nextLength > this.maxContextChars) {
        break;
      }

      collected.unshift(line);
      totalLength = nextLength;
    }

    return collected.join('\n');
  }

  private buildModelMessages(history: BaseMessage[], message: string): BaseMessage[] {
    const context = this.buildConversationContext(history.slice(0, -1));
    const contextMessage = context
      ? new SystemMessage(
          `以下是当前会话里已经发生过的对话，请回答时优先参考这些上下文：\n${context}`,
        )
      : new SystemMessage('这是当前会话的第一轮对话。');

    return [this.systemMessage, contextMessage, new HumanMessage(message)];
  }

  private buildChatResponse(
    sessionId: string,
    message: string,
    reply: string,
    history: BaseMessage[],
  ) {
    return {
      sessionId,
      message,
      reply,
      // 返回当前会话轮次（去掉 System 消息后除以 2）
      turns: Math.floor((history.length - 1) / 2),
    };
  }

  // ── 多轮对话（REST 版本）──────────────────────────────
  async chat(sessionId: string, message: string) {
    // 获取该会话的消息历史
    const history = this.getOrCreateSession(sessionId);

    // 把用户新消息加入历史
    history.push(new HumanMessage(message));

    // 把整理后的会话上下文和当前消息发给模型
    let response: AIMessage;
    try {
      response = await this.llm.invoke(this.buildModelMessages(history, message), {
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

    // 把模型回复也加入历史，下次对话时一起发送
    history.push(response);

    return this.buildChatResponse(
      sessionId,
      message,
      String(response.content),
      history,
    );
  }
}
