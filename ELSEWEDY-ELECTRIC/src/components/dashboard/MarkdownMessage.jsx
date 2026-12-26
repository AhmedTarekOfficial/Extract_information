import { Fragment } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

// Matches inline LaTeX ($...$, \(...\)), bold (**...**), italic (*...*), inline code (`...`),
// and standalone Greek math symbols (Φ, φ, Ω, ω, η, π, μ, Δ, λ, θ) so they always render crisply.
const INLINE_TOKEN_RE =
  /(\\\([^)\n]+?\\\)|\$[^$\n]+?\$|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|`[^`\n]+?`|[ΦφΩωηπμΔλθ](?:_[A-Za-z0-9]+|m\b)?)/g;

const EQUATION_LINE_RE =
  /^(?:\*\*)?\s*[A-Za-zΦφωΩημΔλθ][A-Za-z0-9_′'^()]*\s*=\s*[^=\n]{2,110}(?:\*\*)?$/;

const UNICODE_TO_LATEX = [
  [/Φ_?m\b/g, "\\Phi_m"],
  [/φ_?m\b/g, "\\phi_m"],
  [/Φ/g, "\\Phi"],
  [/φ/g, "\\phi"],
  [/Ω/g, "\\Omega"],
  [/ω/g, "\\omega"],
  [/η/g, "\\eta"],
  [/π/g, "\\pi"],
  [/μ/g, "\\mu"],
  [/Δ/g, "\\Delta"],
  [/λ/g, "\\lambda"],
  [/θ/g, "\\theta"],
  [/×/g, " \\times "],
  [/·/g, " \\cdot "],
  [/÷/g, " \\div "],
  [/±/g, " \\pm "],
  [/≤/g, " \\le "],
  [/≥/g, " \\ge "],
  [/≈/g, " \\approx "],
  [/∝/g, " \\propto "],
  [/√\(([^)]+)\)/g, "\\sqrt{$1}"],
  [/√(\d+|[A-Za-z])/g, "\\sqrt{$1}"],
  [/²/g, "^2"],
  [/³/g, "^3"],
];

function unicodeToLatex(raw) {
  let expr = String(raw || "").trim();
  expr = expr.replace(/^\*\*\s*/, "").replace(/\s*\*\*$/, "").trim();
  // Strip outer $ or \( \) if already wrapped
  if (expr.startsWith("$$") && expr.endsWith("$$")) {
    expr = expr.slice(2, -2).trim();
  } else if (expr.startsWith("\\[") && expr.endsWith("\\]")) {
    expr = expr.slice(2, -2).trim();
  } else if (expr.startsWith("$") && expr.endsWith("$")) {
    expr = expr.slice(1, -1).trim();
  } else if (expr.startsWith("\\(") && expr.endsWith("\\)")) {
    expr = expr.slice(2, -2).trim();
  }

  for (const [pattern, replacement] of UNICODE_TO_LATEX) {
    expr = expr.replace(pattern, replacement);
  }
  return expr;
}

function renderKatexHtml(expr, displayMode = false) {
  try {
    return katex.renderToString(unicodeToLatex(expr), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return null;
  }
}

function MathSpan({ expr, displayMode = false }) {
  const html = renderKatexHtml(expr, displayMode);
  if (!html) {
    return (
      <span className="md-math-fallback" dir="ltr">
        {expr}
      </span>
    );
  }
  if (displayMode) {
    return (
      <div
        className="md-equation-box"
        dir="ltr"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return (
    <span
      className="md-inline-math"
      dir="ltr"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function renderInline(text, keyPrefix = "in") {
  if (!text) return null;
  const tokens = String(text).split(INLINE_TOKEN_RE);

  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!token) return null;

    // Inline LaTeX: $...$ or \(...\)
    if (
      (token.startsWith("$") && token.endsWith("$") && token.length > 2) ||
      (token.startsWith("\\(") && token.endsWith("\\)") && token.length > 4)
    ) {
      return <MathSpan key={key} expr={token} displayMode={false} />;
    }

    // Bold **...** (recursively render math symbols inside bold!)
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={key} className="md-strong">
          {renderInline(token.slice(2, -2), `${key}-b`)}
        </strong>
      );
    }

    // Italic *...*
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return (
        <em key={key} className="md-em">
          {renderInline(token.slice(1, -1), `${key}-i`)}
        </em>
      );
    }

    // Inline code `...`
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code key={key} className="md-inline-code" dir="ltr">
          {token.slice(1, -1)}
        </code>
      );
    }

    // Bare Greek/Math symbols (e.g., Φ, Φ_m, Ω, η, μ, π, Δ) rendered with real KaTeX math glyph
    if (/^[ΦφΩωηπμΔλθ](?:_[A-Za-z0-9]+|m)?$/.test(token)) {
      return <MathSpan key={key} expr={token} displayMode={false} />;
    }

    return <Fragment key={key}>{token}</Fragment>;
  });
}

function isTableSeparator(line) {
  return /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
}

function parseTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/**
 * Clean, zero-XSS React Markdown + KaTeX math renderer tailored for bilingual
 * (Arabic RTL + English LTR) transformer engineering explanations & equations.
 */
function MarkdownMessage({ content }) {
  const lines = String(content || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Display LaTeX block: $$ ... $$ or \[ ... \]
    if (trimmed.startsWith("$$") || trimmed.startsWith("\\[")) {
      const endDelim = trimmed.startsWith("$$") ? "$$" : "\\]";
      if (trimmed.length > endDelim.length * 2 && trimmed.endsWith(endDelim)) {
        blocks.push(<MathSpan key={`dmath-${i}`} expr={trimmed} displayMode />);
        i += 1;
        continue;
      }
      const mathLines = [trimmed.slice(endDelim.length)];
      i += 1;
      while (i < lines.length && !lines[i].trim().endsWith(endDelim)) {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        const last = lines[i].trim();
        mathLines.push(last.slice(0, last.length - endDelim.length));
        i += 1;
      }
      blocks.push(<MathSpan key={`dmath-${i}`} expr={mathLines.join("\n")} displayMode />);
      continue;
    }

    // Fenced code block ```...```
    if (trimmed.startsWith("```")) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre key={`code-${i}`} className="md-code-block" dir="ltr">
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // Markdown Table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx}>{renderInline(h, `th-${i}-${hIdx}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx}>{renderInline(row[cIdx] || "", `td-${i}-${rIdx}-${cIdx}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote / Engineering Note (> ...)
    if (trimmed.startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote key={`bq-${i}`} className="md-callout" dir="auto">
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx}>{renderInline(ql, `bqp-${i}-${qIdx}`)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Headings (# / ## / ###)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const Tag = level <= 2 ? "h3" : "h4";
      blocks.push(
        <Tag key={`h-${i}`} className="md-heading" dir="auto">
          {renderInline(headingMatch[2], `hd-${i}`)}
        </Tag>,
      );
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="md-divider" />);
      i += 1;
      continue;
    }

    // Standalone Equation Line (e.g., **V = 4.44 × f × N × Φ** or E = 4.44 * f * N * Φ_m)
    if (EQUATION_LINE_RE.test(trimmed) && !/[\u0600-\u06ff]/.test(trimmed)) {
      blocks.push(<MathSpan key={`eq-${i}`} expr={trimmed} displayMode />);
      i += 1;
      continue;
    }

    // Ordered List (1. ... 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="md-ol" dir="auto">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `oli-${i}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Unordered List (- ... / * ... / • ...)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="md-ul" dir="auto">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `uli-${i}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Regular paragraph
    const paraLines = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith("$$") ||
        cur.startsWith("\\[") ||
        cur.startsWith("```") ||
        cur.startsWith(">") ||
        /^#{1,4}\s+/.test(cur) ||
        /^[-*_]{3,}$/.test(cur) ||
        /^\d+[.)]\s+/.test(cur) ||
        /^[-*•]\s+/.test(cur) ||
        (EQUATION_LINE_RE.test(cur) && !/[\u0600-\u06ff]/.test(cur))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="md-p" dir="auto">
        {paraLines.map((pl, pIdx) => (
          <Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInline(pl, `pl-${i}-${pIdx}`)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className="md-message">{blocks}</div>;
}

export default MarkdownMessage;
