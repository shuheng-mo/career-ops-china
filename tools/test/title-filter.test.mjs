// title-filter word-boundary matching (ASCII) vs CJK substring.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { judgeTitle, loadTitleFilter } from '../title-filter.mjs';

const F = {
  globalNeg: ['实习', 'Intern', 'Blockchain'],
  tracks: [
    {
      name: 'ai-app',
      positive: ['AI Engineer', 'Full Stack', 'RAG', '大模型', 'Machine Learning'],
      negative: ['Backend Engineer', '嵌入式'],
    },
  ],
};

describe('title-filter 词边界匹配', () => {
  it('"Intern" 不再误杀 International / Internal', () => {
    let r = judgeTitle('International Sales Manager', F);
    assert.equal(r.keep, false);
    assert.ok(!r.why.includes('全局红线'), `应死于无正向命中而非全局红线: ${r.why}`);

    r = judgeTitle('Internal Tools Engineer', F);
    assert.equal(r.keep, false);
    assert.ok(!r.why.includes('全局红线'));
  });

  it('"Intern" 独立成词仍命中全局红线', () => {
    const r = judgeTitle('AI Engineer Intern (Summer 2027)', F);
    assert.equal(r.keep, false);
    assert.match(r.why, /全局红线/);
    assert.match(r.why, /Intern/);
  });

  it('"Full-Stack" 连字符归一后命中 "Full Stack" 正向词', () => {
    const r = judgeTitle('Full-Stack AI Engineer', F);
    assert.equal(r.keep, true);
    assert.deepEqual(r.tracks, ['ai-app']);
  });

  it('方向负词照常生效', () => {
    const r = judgeTitle('Senior Backend Engineer, ML Infra', F);
    assert.equal(r.keep, false);
    assert.match(r.why, /撞/);
  });

  it('CJK 词条保持子串匹配', () => {
    const r = judgeTitle('大模型应用工程师（实习）', F);
    assert.equal(r.keep, false);
    assert.match(r.why, /全局红线/);

    const keep = judgeTitle('高级大模型应用工程师', F);
    assert.equal(keep.keep, true);
    assert.equal(keep.tracks[0], 'ai-app');
  });

  it('线上 portals.yml 冒烟：核心海外标题能过闸', () => {
    const filter = loadTitleFilter();
    assert.ok(filter, 'portals.yml 或模板应存在');
    assert.ok(filter.tracks.length >= 1);
    for (const title of [
      'Applied AI Engineer',
      'Machine Learning Engineer, Platform',
      'Staff Software Engineer, Data Infrastructure',
    ]) {
      const r = judgeTitle(title, filter);
      assert.equal(r.keep, true, `${title} 应过闸: ${r.why}`);
    }
    const blocked = judgeTitle('Engineering Intern — Frontend', filter);
    assert.equal(blocked.keep, false, `实习标题应被拦: ${blocked.why}`);
  });
});
