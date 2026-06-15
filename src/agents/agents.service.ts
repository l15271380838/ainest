// src/agents/agents.service.ts

import {
  Injectable,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ChatOllama } from '@langchain/ollama';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import {
  BaseMessage,
  HumanMessage,
  AIMessage,
  ToolMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { config } from '../config';

@Injectable()
export class AgentsService {
  private readonly agentSystemPrompt = `
你是一个会调用工具的中文助手。

请严格遵守这些规则：
1. 询问当前时间、日期、星期时，只调用一次 get_current_time，然后直接回答用户。
2. unit_converter 只能用于长度（km/m/cm/mm）和温度（celsius/fahrenheit）换算，绝不能用于日期、时间、时区。
3. 工具已经返回结果后，优先直接整理成最终答案，不要继续调用无关工具。
4. 如果某个工具调用失败，不要重复相同类型的失败调用，应基于已有结果直接回答或说明限制。
`;

  // Agent 使用的模型，temperature 设低一点让决策更稳定
  private llm = new ChatOllama({
    model: config.ollama.chatModel,
    baseUrl: config.ollama.baseUrl,
    temperature: 0.1,
    numCtx: config.ollama.numCtx,
    numPredict: config.ollama.numPredict,
    keepAlive: config.ollama.keepAlive,
    streaming: config.ollama.stream,
    think: config.ollama.think,
  });

  private getTimeoutSignal() {
    return AbortSignal.timeout(config.ollama.requestTimeoutMs);
  }

  private handleOllamaError(error: unknown): never {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new RequestTimeoutException(
        `Ollama 响应超时（>${config.ollama.requestTimeoutMs}ms）`,
      );
    }

    throw new ServiceUnavailableException('Ollama 当前不可用，请稍后重试');
  }

  // ── 定义工具（Tools）──────────────────────────────────
  // 工具就是模型可以调用的函数
  // tool() 把普通函数包装成 LangChain 能识别的工具格式

  // 工具一：计算器
  private calculatorTool = tool(
    async ({ expression }: { expression: string }) => {
      try {
        // 用 Function 执行数学表达式（注意：生产环境要用安全的计算库）
        // eslint-disable-next-line no-new-func
        const result = new Function(`return ${expression}`)();
        return `计算结果：${expression} = ${result}`;
      } catch {
        return `计算出错：无法计算 ${expression}`;
      }
    },
    {
      // 工具名称（模型根据这个决定什么时候调用）
      name: 'calculator',
      // 工具描述（模型根据这个理解工具的用途）
      description:
        '数学计算器，用于计算数学表达式，例如 2+3*4、sqrt(16)、100/5',
      // 参数 Schema（告诉模型需要传什么参数）
      schema: z.object({
        expression: z.string().describe('数学表达式，例如 2+3*4'),
      }),
    },
  );

  // 工具二：获取当前时间
  private timeTool = tool(
    async () => {
      const now = new Date();
      return `当前时间：${now.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`;
    },
    {
      name: 'get_current_time',
      description: '获取当前的日期和时间',
      schema: z.object({}),
    },
  );

  // 工具三：单位换算
  private unitConverterTool = tool(
    async ({
      value,
      fromUnit,
      toUnit,
    }: {
      value: number;
      fromUnit: string;
      toUnit: string;
    }) => {
      const conversions: Record<string, Record<string, number>> = {
        // 长度（基准：米）
        km: { m: 1000, cm: 100000, mm: 1000000 },
        m: { km: 0.001, cm: 100, mm: 1000 },
        // 温度（特殊处理）
        celsius: { fahrenheit: 1 },
        fahrenheit: { celsius: 1 },
      };

      // 温度特殊换算
      if (fromUnit === 'celsius' && toUnit === 'fahrenheit') {
        const result = (value * 9) / 5 + 32;
        return `${value}°C = ${result.toFixed(2)}°F`;
      }
      if (fromUnit === 'fahrenheit' && toUnit === 'celsius') {
        const result = ((value - 32) * 5) / 9;
        return `${value}°F = ${result.toFixed(2)}°C`;
      }

      // 普通换算
      const rate = conversions[fromUnit]?.[toUnit];
      if (!rate) return `不支持 ${fromUnit} 到 ${toUnit} 的换算`;
      return `${value} ${fromUnit} = ${value * rate} ${toUnit}`;
    },
    {
      name: 'unit_converter',
      description:
        '单位换算工具，支持长度（km/m/cm/mm）和温度（celsius/fahrenheit）换算',
      schema: z.object({
        value: z.coerce.number().describe('要换算的数值'),
        fromUnit: z
          .string()
          .trim()
          .toLowerCase()
          .describe('原单位，例如 km、celsius'),
        toUnit: z
          .string()
          .trim()
          .toLowerCase()
          .describe('目标单位，例如 m、fahrenheit'),
      }),
    },
  );

  // ── Agent 核心逻辑 ─────────────────────────────────────
  async runAgent(userMessage: string) {
    if (this.isSimpleCurrentTimeQuestion(userMessage)) {
      return this.answerCurrentTimeQuestion(userMessage);
    }

    // 把所有工具绑定到模型
    // bindTools 告诉模型"你可以调用这些工具"
    const tools = [this.calculatorTool, this.timeTool, this.unitConverterTool];
    const llmWithTools = this.llm.bindTools(tools);

    // 工具 Map，用于根据名称找到对应工具函数
    const toolMap = {
      calculator: this.calculatorTool,
      get_current_time: this.timeTool,
      unit_converter: this.unitConverterTool,
    };

    // 消息历史（Agent 的"短期记忆"）
    const messages: BaseMessage[] = [
      new SystemMessage(this.agentSystemPrompt),
      new HumanMessage(userMessage),
    ];

    const steps: string[] = [];
    let lastSuccessfulToolResult: string | null = null;
    let lastToolError: string | null = null;
    const toolFailureCount = new Map<string, number>();
    let shouldStopEarly = false;

    // Agent 循环：最多执行 5 轮，防止无限循环
    for (let i = 0; i < 5; i++) {
      // 调用模型，让它决定下一步做什么
      let response: AIMessage;
      try {
        response = await llmWithTools.invoke(messages, {
          signal: this.getTimeoutSignal(),
        });
      } catch (error) {
        this.handleOllamaError(error);
      }
      messages.push(response);

      // 如果模型没有调用工具，说明它已经有了最终答案
      if (!response.tool_calls || response.tool_calls.length === 0) {
        const finalResponse = this.getTextContent(response.content);
        if (finalResponse) {
          steps.push(`[最终回答] ${finalResponse}`);
        }
        break;
      }

      // 模型决定调用工具，执行所有工具调用
      for (const toolCall of response.tool_calls) {
        const toolFn = toolMap[toolCall.name];
        if (!toolFn) {
          steps.push(`[工具不存在] ${toolCall.name}`);
          continue;
        }

        steps.push(
          `[调用工具] ${toolCall.name}(${JSON.stringify(toolCall.args)})`,
        );

        // 执行工具，获取结果
        let toolResult: string;
        try {
          toolResult = String(await toolFn.invoke(toolCall.args));
          lastSuccessfulToolResult = toolResult;
          steps.push(`[工具结果] ${toolResult}`);
        } catch (error) {
          toolResult =
            error instanceof Error
              ? `工具调用失败：${error.message}`
              : '工具调用失败：未知错误';
          lastToolError = toolResult;
          steps.push(`[工具错误] ${toolResult}`);

          const failureCount = (toolFailureCount.get(toolCall.name) ?? 0) + 1;
          toolFailureCount.set(toolCall.name, failureCount);
          if (failureCount >= 2) {
            shouldStopEarly = true;
          }
        }

        // 把工具结果加入消息历史，让模型看到结果后继续思考
        messages.push(
          new ToolMessage({
            content: toolResult,
            tool_call_id: toolCall.id ?? '',
            status: toolResult.startsWith('工具调用失败') ? 'error' : 'success',
          }),
        );
      }

      if (shouldStopEarly) {
        break;
      }
    }

    // 获取最终回答（最后一条 AI 消息的内容）
    const lastAIMessage = [...messages]
      .reverse()
      .find(
        (m) => m instanceof AIMessage && this.getTextContent(m.content).length > 0,
      );
    const finalAnswer =
      (lastAIMessage instanceof AIMessage &&
        this.getTextContent(lastAIMessage.content)) ||
      lastSuccessfulToolResult ||
      lastToolError ||
      '无法得出答案';

    return {
      question: userMessage,
      steps,
      answer: finalAnswer,
    };
  }

  private isSimpleCurrentTimeQuestion(userMessage: string) {
    const normalizedMessage = userMessage.replace(/\s+/g, '');
    return /(现在几点|几点了|当前时间|现在时间|今天几号|今天星期几|现在日期)/.test(
      normalizedMessage,
    );
  }

  private async answerCurrentTimeQuestion(userMessage: string) {
    const toolResult = String(await this.timeTool.invoke({}));

    return {
      question: userMessage,
      steps: [
        '[调用工具] get_current_time({})',
        `[工具结果] ${toolResult}`,
        `[最终回答] ${toolResult}`,
      ],
      answer: toolResult,
    };
  }

  private getTextContent(content: AIMessage['content']) {
    if (typeof content === 'string') {
      return content.trim();
    }

    if (Array.isArray(content)) {
      return content
        .map((item) => {
          if (typeof item === 'string') {
            return item;
          }

          if ('text' in item && typeof item.text === 'string') {
            return item.text;
          }

          return '';
        })
        .join(' ')
        .trim();
    }

    return '';
  }
}
