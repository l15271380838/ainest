import { Injectable } from '@nestjs/common';
import { ChatOllama } from '@langchain/ollama';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { StringOutputParser } from '@langchain/core/output_parsers';
import {
  RunnableSequence,
  RunnablePassthrough,
} from '@langchain/core/runnables';
import { config } from '../config';
import { Result } from 'pg';
import { title } from 'process';

@Injectable()
export class ChainsService {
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
  private parser = new StringOutputParser();
  // 场景：文章润色（分析 → 润色）
  async polishArticle(article: string) {
    // 第一步：分析文章问题
    const analyzePrompt = ChatPromptTemplate.fromMessages([
      ['system', '你是专业编辑，只输出问题列表，不要其他内容。'],
      ['human', '分析这篇文章存在哪些问题：\n\n{article}'],
    ]);
    // 第2步：润色文章问题
    const polishPrompt = ChatPromptTemplate.fromMessages([
      ['system', '你是专业编辑，根据问题润色，不要其他内容。'],
      ['human', '原文：{article}润色这篇文章：\n\n{issues}'],
    ]);
    // 第一条链：article → 分析问题 → issues 字符串
    const analyzeChain = RunnableSequence.from([
      (articleInput: string) => ({ article: articleInput }),
      analyzePrompt,
      this.llm,
      this.parser,
    ]);

    // 第二条链：{ article, issues } → 润色文章 → 最终文章
    const polishChain = polishPrompt.pipe(this.llm).pipe(this.parser);
    // RunnableSequence：把多个步骤组合成一个完整链
    const fullChain = RunnableSequence.from([
      // 步骤一：同时保留原文，并调用分析链得到 issues
      {
        article: new RunnablePassthrough(),
        issues: analyzeChain,
      },
      // 步骤二：把 { article, issues } 传给润色链
      polishChain,
    ]);

    // invoke 传入原始文章，链自动完成所有步骤
    const result = await fullChain.invoke(article);

    return { article: article, result };
  }

  //顺序链==场景：博客生成（关键词 → 大纲 → 文章 → SEO 标题）
  async shunxulian(text: string) {
    const sep1p = ChatPromptTemplate.fromMessages([
      ['system', '你是专业编辑，根据关键词生成大纲，不要其他内容。'],
      ['human', '关键词：{text}。生成大纲，30字左右'],
    ]);
    const sep2p = ChatPromptTemplate.fromMessages([
      ['system', '你是专业编辑，根据大纲提取标题，不要其他内容。'],
      ['human', '大纲:{dagang}生成标题，15字左右'],
    ]);
    const sep3p = ChatPromptTemplate.fromMessages([
      ['system', '你是专业编辑，根据标题生成seo标题，不要其他内容。'],
      ['human', '标题:{title},生成seo标题，15字左右'],
    ]);

    // 1
    const sep1Chain = sep1p.pipe(this.llm).pipe(this.parser);
    const dagang = await sep1Chain.invoke({ text });
    //2
    const sep2Chain = sep2p.pipe(this.llm).pipe(this.parser);
    const title = await sep2Chain.invoke({ dagang });
    //3
    const sep3Chain = sep3p.pipe(this.llm).pipe(this.parser);
    const seotitle = await sep3Chain.invoke({ title });

    return {
      result: seotitle,
      text: text,
      dg: dagang,
      title: title,
      seotitle: seotitle,
    };
  }
}
