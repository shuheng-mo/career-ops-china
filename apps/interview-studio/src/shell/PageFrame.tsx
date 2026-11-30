// 页面框架（两棵树共用）：PageHeader + PageBody。DemoTag 仅 demo 模式渲染。
import React from 'react';
import { DemoTag } from '../components/ui';
import { MODE } from '../mode';

function PageHeaderUI({ title, sub, tools }: { title: string; sub: string; tools?: React.ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        <div className="page-sub">{sub}</div>
      </div>
      <div className="page-tools">
        {tools}
        {MODE === 'demo' ? <DemoTag /> : null}
      </div>
    </header>
  );
}

export function Page({ title, sub, tools, children }: { title: string; sub: string; tools?: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <PageHeaderUI title={title} sub={sub} tools={tools} />
      <div className="page-body">{children}</div>
    </>
  );
}
