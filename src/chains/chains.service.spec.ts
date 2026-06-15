import { Test, TestingModule } from '@nestjs/testing';
import { AIMessage } from '@langchain/core/messages';
import { ChainsService } from './chains.service';

describe('ChainsService', () => {
  let service: ChainsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ChainsService],
    }).compile();

    service = module.get<ChainsService>(ChainsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('passes article and issues into the prompt chain', async () => {
    const serializeInput = (input: unknown): string => {
      if (typeof input === 'string') {
        return input;
      }

      if (Array.isArray(input)) {
        return input.map(serializeInput).join('\n');
      }

      if (input && typeof input === 'object') {
        if (
          'toChatMessages' in input &&
          typeof input.toChatMessages === 'function'
        ) {
          return serializeInput(input.toChatMessages());
        }

        if ('messages' in input && Array.isArray(input.messages)) {
          return serializeInput(input.messages);
        }

        if ('content' in input) {
          return typeof input.content === 'string'
            ? input.content
            : JSON.stringify(input.content);
        }
      }

      return String(input);
    };

    const invokeMock = jest
      .spyOn((service as any).llm, 'invoke')
      .mockImplementation(async (input: unknown) => {
        const renderedPrompt = serializeInput(input);

        if (renderedPrompt.includes('分析这篇文章存在哪些问题')) {
          return new AIMessage('段落衔接不顺，表达重复。');
        }

        if (renderedPrompt.includes('润色这篇文章')) {
          return new AIMessage('这是润色后的文章。');
        }

        throw new Error(`Unexpected prompt: ${renderedPrompt}`);
      });

    const result = await service.polishArticle('这是一篇待润色的文章。');

    expect(result).toEqual({
      article: '这是一篇待润色的文章。',
      result: '这是润色后的文章。',
    });

    expect(invokeMock).toHaveBeenCalledTimes(2);

    const firstPrompt = serializeInput(invokeMock.mock.calls[0][0]);
    const secondPrompt = serializeInput(invokeMock.mock.calls[1][0]);

    expect(firstPrompt).toContain('分析这篇文章存在哪些问题');
    expect(firstPrompt).toContain('这是一篇待润色的文章。');
    expect(secondPrompt).toContain('原文：这是一篇待润色的文章。润色这篇文章');
    expect(secondPrompt).toContain('段落衔接不顺，表达重复。');
  });
});
