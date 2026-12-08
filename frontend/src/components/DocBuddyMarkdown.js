import React, { memo, useEffect, useRef, useState } from 'react';
import Markdown from 'markdown-to-jsx';
import { useLanguage } from '../contexts/LanguageContext';

function ScrollableTable({ children }) {
  const { language } = useLanguage();
  const containerRef = useRef(null);
  const tableRef = useRef(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const measure = () => setOverflows(container.scrollWidth > container.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(tableRef.current);
    return () => observer.disconnect();
  }, []);

  const label = language === 'ar' ? 'جدول في الإجابة' : 'Tableau dans la réponse';

  return (
    <div
      className="docbuddy-table-scroll"
      ref={containerRef}
      role={overflows ? 'region' : undefined}
      aria-label={overflows ? label : undefined}
      tabIndex={overflows ? 0 : undefined}
    >
      <table ref={tableRef}>{children}</table>
    </div>
  );
}

function AnswerLink({ href, children }) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return children;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return children;
  return <a href={url.href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

const ReplyHeading = ({ children }) => <h3>{children}</h3>;
const ReplySubheading = ({ children }) => <h4>{children}</h4>;
const ReplyDetailHeading = ({ children }) => <h5>{children}</h5>;

const markdownOptions = {
  disableParsingRawHTML: true,
  disableFrontmatter: true,
  forceBlock: true,
  wrapper: null,
  overrides: {
    h1: ReplyHeading,
    h2: ReplyHeading,
    h3: ReplyHeading,
    h4: ReplySubheading,
    h5: ReplyDetailHeading,
    h6: ReplyDetailHeading,
    table: ScrollableTable,
    a: AnswerLink,
    img: () => null,
  },
};

const DocBuddyMarkdown = memo(function DocBuddyMarkdown({ text }) {
  return <Markdown options={markdownOptions}>{text}</Markdown>;
});

export default DocBuddyMarkdown;
