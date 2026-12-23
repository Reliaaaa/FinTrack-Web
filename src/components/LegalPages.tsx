'use client';

import { useEffect, type ReactNode } from 'react';
import { BrandMark } from './BrandMark';
import { LegalLinks } from './LegalLinks';
import type { LegalDocument } from '@/content/legal';

export function LegalDocumentPage({ legalDocument }: { legalDocument: LegalDocument }) {
  useEffect(() => {
    const root = document.documentElement;
    const previousTheme = root.dataset.theme;
    try {
      const savedTheme = localStorage.getItem('fintrack-theme');
      root.dataset.theme = savedTheme === 'dark' || (savedTheme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    } catch { root.dataset.theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
    return () => {
      if (previousTheme) root.dataset.theme = previousTheme;
      else delete root.dataset.theme;
    };
  }, []);

  return <div className="legal-page">
    <a className="legal-skip-link" href="#legal-content">Lewati ke isi</a>
    <header className="legal-header">
      <a className="legal-brand" href="/" aria-label="FinTrack, kembali ke aplikasi">
        <BrandMark /><span>FinTrack</span>
      </a>
      <a className="legal-back" href="/">Kembali ke FinTrack</a>
    </header>
    <main id="legal-content" className="legal-document" tabIndex={-1}>
      <p className="eyebrow">INFORMASI HUKUM</p>
      <h1>{legalDocument.title}</h1>
      <p className="legal-updated">{legalDocument.updatedAt}</p>
      <div className="legal-introduction">{legalDocument.introduction.map((paragraph, index) => <p key={index}>{linkedText(paragraph)}</p>)}</div>
      {legalDocument.sections.map((section, index) => <section className="legal-section" key={`${section.title}-${index}`} aria-labelledby={`legal-section-${index}`}>
        <h2 id={`legal-section-${index}`}>{section.title}</h2>
        {section.paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{linkedText(paragraph)}</p>)}
        {section.bullets && <ul>{section.bullets.map((bullet, bulletIndex) => <li key={bulletIndex}>{linkedText(bullet)}</li>)}</ul>}
      </section>)}
      <footer className="legal-footer"><span>FinTrack</span><LegalLinks /></footer>
    </main>
  </div>;
}

function linkedText(text: string) {
  const parts: ReactNode[] = [];
  const pattern = /https:\/\/[^\s]+/g;
  let lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const raw = match[0];
    const url = raw.replace(/[.,;!?)]*$/, '');
    if (!url) continue;
    const start = match.index ?? 0;
    parts.push(text.slice(lastIndex, start));
    parts.push(<a key={`${start}-${url}`} href={url} target="_blank" rel="noreferrer">{url}</a>);
    parts.push(raw.slice(url.length));
    lastIndex = start + raw.length;
  }
  parts.push(text.slice(lastIndex));
  return parts;
}
