import { LogoMark } from "@forwend/ui-web";
import type { CSSProperties, ReactNode } from "react";
import {
  documentPages,
  headHeight,
  PAGE,
  rowHeight,
  tailHeight,
} from "@/features/invoices/lib/invoice-document";

/** A length on the page in mm, scaled to the sheet's width. */
const mm = (n: number) => `calc(var(--mm) * ${n})`;
/** A font size in points: 1 pt is 0.3528 mm. */
const pt = (n: number) => mm(n * 0.3528);

interface DocumentParty {
  name: string;
  lines: readonly string[];
}

interface DocumentLine {
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

export interface InvoiceDocumentProps {
  kind: string;
  number: string;
  reference: string;
  testnet: boolean;
  amount: string;
  statusLine: string;
  amountSub?: string;
  from: DocumentParty | null;
  to: DocumentParty | null;
  facts: readonly (readonly [string, string])[];
  title: string;
  lines: readonly DocumentLine[];
  totals: readonly (readonly [string, string])[];
  note: string;
  pay: readonly string[];
  label: string; // read aloud in place of the drawing
}

/** The invoice as its PDF draws it, scaled to fit. */
export function InvoiceDocument(props: InvoiceDocumentProps) {
  const { kind, number, lines, label } = props;
  const pages = documentPages(
    lines.map((line) => rowHeight(line.description)),
    headHeight([props.from, props.to].map((party) => (party ? [party.name, ...party.lines] : []))),
    tailHeight(props.totals.length, props.note, props.pay.length),
  );
  return (
    <figure
      aria-label={label}
      className="flex flex-col gap-4 font-[family-name:var(--fw-font-document-loaded,var(--fw-font-sans))]"
    >
      {pages.map((rows, i) => (
        <Page
          // biome-ignore lint/suspicious/noArrayIndexKey: pages are positions, not records
          key={i}
          footerLeft={`${kind} ${number}`}
          footerRight={`Page ${i + 1} of ${pages.length}`}
        >
          {i === 0 ? <Head {...props} /> : null}
          {rows.length ? <Items {...props} rows={rows} first={i === 0} /> : null}
          {i === pages.length - 1 ? <Tail {...props} /> : null}
        </Page>
      ))}
    </figure>
  );
}

function Page({
  footerLeft,
  footerRight,
  children,
}: {
  footerLeft: string;
  footerRight: string;
  children: ReactNode;
}) {
  return (
    // White paper in either theme, as the file prints.
    <div
      data-theme="light"
      className="@container relative aspect-[210/297] w-full overflow-hidden rounded-sm bg-surface text-ink shadow-md ring-1 ring-line"
    >
      <div
        className="absolute inset-0 flex flex-col"
        style={{ "--mm": "calc(100cqw / 210)", padding: mm(PAGE.margin) } as CSSProperties}
      >
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        <div
          className="flex items-center justify-between text-subtle"
          style={{ fontSize: pt(7.5) }}
        >
          <span>{footerLeft}</span>
          <span>{footerRight}</span>
        </div>
      </div>
    </div>
  );
}

function Head({
  kind,
  number,
  reference,
  testnet,
  title,
  lines,
  amount,
  statusLine,
  amountSub,
  from,
  to,
  facts,
}: InvoiceDocumentProps) {
  const heroTitle = lines.length > 0 && title ? title : `${kind} ${number}`.trim();
  const visibleFacts = facts.filter(([, value]) => value);
  return (
    <>
      <div className="flex items-start justify-between">
        <span className="flex items-center" style={{ gap: mm(3) }}>
          <span
            className="flex items-center font-bold"
            style={{ fontSize: pt(14), lineHeight: mm(7.5), gap: mm(1.5) }}
          >
            {/* The mark's viewBox has empty space here: 1 mm at each side, and more above than below. */}
            <span style={{ width: mm(7), height: mm(7), marginLeft: mm(-1), marginTop: mm(-0.3) }}>
              <LogoMark className="size-full" />
            </span>
            Forwend
          </span>
          {testnet ? (
            <span
              className="border border-line bg-surface-2 font-bold text-muted"
              style={{
                fontSize: pt(7.5),
                borderRadius: mm(1.4),
                paddingInline: mm(2.4),
                paddingBlock: mm(0.7),
              }}
            >
              Testnet
            </span>
          ) : null}
        </span>
        <span className="flex flex-col items-end text-right">
          <span className="font-bold" style={{ fontSize: pt(14), lineHeight: mm(7.5) }}>
            {kind}
          </span>
          <span className="text-muted" style={{ fontSize: pt(9.5) }}>
            {number}
          </span>
          {reference ? (
            <span className="text-muted" style={{ fontSize: pt(9) }}>
              Reference {reference}
            </span>
          ) : null}
        </span>
      </div>
      <div
        className="w-full bg-accent"
        style={{ height: mm(0.55), marginTop: mm(4), marginBottom: mm(7) }}
      />
      {/* Unboxed Forwend Editorial hero row locked to the 52 / 48 vertical axis. */}
      <div
        className="grid grid-cols-[52fr_48fr] items-end"
        style={{ columnGap: mm(4), marginBottom: mm(6) }}
      >
        <div className="min-w-0">
          <p
            className="font-bold leading-tight [overflow-wrap:anywhere]"
            style={{ fontSize: pt(12.5) }}
          >
            {heroTitle}
          </p>
          {statusLine ? (
            <p className="text-muted" style={{ fontSize: pt(9), marginTop: mm(1.4) }}>
              {statusLine}
            </p>
          ) : null}
        </div>
        <div className="min-w-0 text-right">
          <p
            className="font-bold tabular-nums leading-none [overflow-wrap:anywhere]"
            style={{ fontSize: pt(20) }}
          >
            {amount}
          </p>
          {amountSub ? (
            <p className="text-subtle" style={{ fontSize: pt(8.5), marginTop: mm(1.2) }}>
              {amountSub}
            </p>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-[52fr_48fr]" style={{ columnGap: mm(4) }}>
        {from ? <Party heading="From" party={from} /> : <span />}
        {to ? <Party heading="Billed to" party={to} /> : null}
      </div>
      {visibleFacts.length ? (
        <dl
          className={`grid ${visibleFacts.length > 3 ? "grid-cols-4" : "grid-cols-[26fr_26fr_48fr]"}`}
          style={{ marginTop: mm(5.5), columnGap: mm(3) }}
        >
          {visibleFacts.map(([term, value]) => (
            <div key={term} className="min-w-0">
              <dt className="text-subtle" style={{ fontSize: pt(8) }}>
                {term}
              </dt>
              <dd className="[overflow-wrap:anywhere]" style={{ fontSize: pt(9.2) }}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}

function Party({ heading, party }: { heading: string; party: DocumentParty }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <p className="font-bold text-subtle" style={{ fontSize: pt(7.5) }}>
        {heading}
      </p>
      <p className="font-bold" style={{ fontSize: pt(10), marginTop: mm(0.5) }}>
        {party.name}
      </p>
      {party.lines.filter(Boolean).map((line) => (
        <p key={line} className="whitespace-pre-line text-muted" style={{ fontSize: pt(9.5) }}>
          {line}
        </p>
      ))}
    </div>
  );
}

const COLUMNS = "grid grid-cols-[52fr_8fr_20fr_20fr] gap-x-[calc(var(--mm)*4)]";

function Items({
  lines,
  rows,
  first,
}: InvoiceDocumentProps & { rows: readonly number[]; first: boolean }) {
  return (
    <div style={{ marginTop: first ? mm(6) : 0 }}>
      <div
        className={`${COLUMNS} border-b border-line font-bold text-subtle`}
        style={{ fontSize: pt(7.5), paddingBottom: mm(1.5) }}
      >
        <span>Description</span>
        <span className="text-right">Qty</span>
        <span className="text-right">Unit price</span>
        <span className="text-right">Amount</span>
      </div>
      {rows.map((i) => {
        const line = lines[i];
        if (!line) return null;
        return (
          <div
            key={i}
            className={`${COLUMNS} border-b border-line/50 tabular-nums`}
            style={{
              fontSize: pt(9.5),
              paddingBlock: mm(PAGE.rowPad),
              lineHeight: mm(PAGE.rowLine),
            }}
          >
            <span className="[overflow-wrap:anywhere]">{line.description}</span>
            <span className="text-right">{line.quantity}</span>
            <span className="text-right">{line.unitPrice}</span>
            <span className="text-right">{line.amount}</span>
          </div>
        );
      })}
    </div>
  );
}

function Tail({ kind, totals, note, pay }: InvoiceDocumentProps) {
  const hasPriorRows = totals.length > 1;
  return (
    <>
      <dl
        className="ml-auto flex w-[48%] flex-col"
        style={{ marginTop: mm(1.5), fontSize: pt(9.5) }}
      >
        {totals.map(([term, value], i) => {
          const isFinal = i === totals.length - 1;
          return (
            <div
              key={term}
              className={`flex justify-between ${isFinal ? "font-bold" : "text-muted"} ${
                isFinal && hasPriorRows ? "border-t border-line/60" : ""
              }`}
              style={{
                paddingBlock: mm(1),
                paddingTop: isFinal && hasPriorRows ? mm(1.8) : mm(1),
                marginTop: isFinal && hasPriorRows ? mm(0.8) : undefined,
                fontSize: isFinal ? pt(10.5) : undefined,
              }}
            >
              <dt>{term}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          );
        })}
      </dl>
      {note ? (
        <div style={{ marginTop: mm(6) }}>
          <p className="font-bold text-subtle" style={{ fontSize: pt(7.5) }}>
            Note
          </p>
          <p
            className="line-clamp-4 whitespace-pre-line text-muted [overflow-wrap:anywhere]"
            style={{ fontSize: pt(9.5) }}
          >
            {note}
          </p>
        </div>
      ) : null}
      {pay.length ? (
        <div className="mt-auto" style={{ paddingTop: mm(6), paddingBottom: mm(4) }}>
          <div
            className="flex items-start border border-line"
            style={{
              padding: mm(5),
              borderRadius: mm(2),
              gap: mm(6),
            }}
          >
            {/* The file prints the pay link's QR code here; the preview has no link yet. */}
            <span
              aria-hidden
              className="shrink-0 border border-dashed border-line-strong"
              style={{ width: mm(24), height: mm(24) }}
            />
            <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
              <span className="font-bold" style={{ fontSize: pt(11) }}>
                Pay this {kind.toLowerCase()}
              </span>
              {pay.map((line) => (
                <span key={line} style={{ fontSize: pt(9.5) }}>
                  {line}
                </span>
              ))}
            </span>
          </div>
        </div>
      ) : null}
    </>
  );
}
