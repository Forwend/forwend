import { highlight } from "sugar-high";
import { CodeBlockCopy } from "./code-block-copy";

export interface CodeBlockProps {
  code: string;
  language: string;
}

export function CodeBlock({ code, language }: CodeBlockProps) {
  const html = highlight(code);
  return (
    <div
      data-theme="dark"
      className="overflow-hidden rounded-lg border border-line bg-sunken text-ink"
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-2 text-xs text-subtle">
        <span className="font-mono">{language}</span>
        <CodeBlockCopy code={code} />
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset groups form controls; this names a scroll area */}
      <div
        role="group"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users scroll long lines sideways
        tabIndex={0}
        aria-label={`${language} code`}
        className="fw-scroll-fade overflow-x-auto focus-visible:-outline-offset-2"
      >
        <pre className="fw-code p-4 font-mono text-sm leading-relaxed">
          {/* biome-ignore lint/security/noDangerouslySetInnerHtml: sugar-high escapes the code text and only adds its own span markup */}
          <code dangerouslySetInnerHTML={{ __html: html }} />
        </pre>
      </div>
    </div>
  );
}
