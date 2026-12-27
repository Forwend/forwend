"use client";

import {
  BUTTON_VARIANTS,
  Button,
  DateRangePicker,
  Dialog,
  IconButton,
  SegmentedControl,
} from "@forwend/ui-web";
import { Download } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { BILLING_THEN } from "@/features/profiles/constants/profile";
import { billingDetailsHref } from "@/features/profiles/lib/profile";
import {
  recordsCurrencySaveKey,
  useDownloadStatementMutation,
  useGetRecordsCurrencyQuery,
  useLazyExportTransactionsQuery,
  useSetRecordsCurrencyMutation,
} from "@/features/transactions/api/transactions-api";
import { RecordsCurrency } from "@/features/transactions/components/records-currency";
import { TOO_MANY_TRANSACTIONS } from "@/features/transactions/constants/transactions";
import { TRANSACTIONS_COPY as COPY } from "@/features/transactions/constants/transactions-copy";
import { apiError, notFound } from "@/shared/api/api-error";

const tooMany = (failure: unknown) => apiError(failure).code === TOO_MANY_TRANSACTIONS;

const FILES = { csv: "csv", pdf: "pdf" } as const;
type ExportFile = keyof typeof FILES;
const FILE_OPTIONS = Object.values(FILES).map((value) => ({
  value,
  label: COPY.exportFiles[value],
}));

export interface ExportTransactionsProps {
  profileId: string;
  disabled: boolean;
  compact?: boolean; // an icon, as in the phone's top bar
}

export function ExportTransactions({
  profileId,
  disabled,
  compact = false,
}: ExportTransactionsProps) {
  const [exportCsv, { isFetching }] = useLazyExportTransactionsQuery();
  const [statement, statementState] = useDownloadStatementMutation();
  const currency = useGetRecordsCurrencyQuery(profileId);
  const [, savingCurrency] = useSetRecordsCurrencyMutation({
    fixedCacheKey: recordsCurrencySaveKey(profileId),
  });
  const currencyReady =
    currency.currentData !== undefined &&
    !currency.isFetching &&
    !currency.isError &&
    !savingCurrency.isLoading &&
    !savingCurrency.isError;
  const [file, setFile] = useState<ExportFile>(FILES.csv);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dayError, setDayError] = useState("");
  const [error, setError] = useState("");
  // The dialog keeps its content while closed: each opening remounts the currency field.
  const [opened, setOpened] = useState(0);
  const actions = useRef<HTMLDivElement>(null);
  const days = useRef<HTMLDivElement>(null);

  const save = (url: string, name: string) => {
    Object.assign(document.createElement("a"), { href: url, download: name }).click();
    // Defer revocation so Safari/Firefox finish starting the blob download before the URL disappears.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    actions.current?.closest("dialog")?.close();
  };

  const checkDays = (statementDays: boolean) => {
    const shown = statementDays && (!from || !to) ? COPY.statementDays : "";
    flushSync(() => {
      setDayError(shown);
      setError("");
    });
    if (!shown) return true;
    days.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    return false;
  };

  const downloadStatement = async () => {
    if (!currencyReady || !checkDays(true)) return;
    try {
      save(await statement({ profileId, from, to }).unwrap(), COPY.statementFile(from, to));
    } catch (failure) {
      setError(
        notFound(failure)
          ? COPY.statementNeedsBilling
          : tooMany(failure)
            ? COPY.tooManyTransactions
            : COPY.statementFailed,
      );
    }
  };

  const download = async () => {
    if (!currencyReady || !checkDays(false)) return;
    try {
      const csv = await exportCsv({
        profileId,
        from: from || undefined,
        to: to || undefined,
      }).unwrap();
      save(URL.createObjectURL(new Blob([csv], { type: "text/csv" })), COPY.csvFile);
    } catch (failure) {
      setError(tooMany(failure) ? COPY.tooManyTransactions : COPY.exportFailed);
    }
  };

  return (
    <Dialog
      triggerLabel={COPY.export}
      title={COPY.exportTitle}
      trigger={(open) => {
        const start = () => {
          setError("");
          setDayError("");
          if (savingCurrency.isError) savingCurrency.reset();
          setOpened((n) => n + 1);
          open();
        };
        return compact ? (
          <IconButton label={COPY.export} size="md" onClick={start} disabled={disabled}>
            <Download aria-hidden className="size-[var(--fw-icon-md)]" />
          </IconButton>
        ) : (
          <Button variant={BUTTON_VARIANTS.secondary} onClick={start} disabled={disabled}>
            <Download aria-hidden className="size-[var(--fw-icon-sm)]" />
            {COPY.export}
          </Button>
        );
      }}
    >
      <fieldset disabled={isFetching || statementState.isLoading} className="min-w-0">
        <SegmentedControl
          label={COPY.exportFile}
          options={FILE_OPTIONS}
          value={file}
          onValueChange={(next) => {
            setFile(next);
            setDayError("");
            setError("");
          }}
          className="w-full"
        />
      </fieldset>
      <div ref={days} className="mt-4">
        <DateRangePicker
          label={COPY.exportPeriod}
          value={{ from: from || null, to: to || null }}
          placeholder={file === FILES.pdf ? COPY.chooseDays : undefined}
          note={COPY.periodNote}
          error={dayError || undefined}
          clearLabel={COPY.clearPeriod}
          onChange={(range) => {
            setFrom(range.from ?? "");
            setTo(range.to ?? "");
            setDayError("");
          }}
        />
      </div>
      <div className="mt-4">
        <RecordsCurrency key={opened} profileId={profileId} />
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
          {error === COPY.statementNeedsBilling ? (
            <>
              {" "}
              <Link
                href={billingDetailsHref(BILLING_THEN.transactions)}
                className="font-medium underline underline-offset-2"
              >
                {COPY.addBillingDetails}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      <div ref={actions} className="mt-5 flex justify-end">
        <Button
          loading={isFetching || statementState.isLoading}
          disabled={!currencyReady}
          onClick={file === FILES.pdf ? downloadStatement : download}
          className="phone:w-full"
        >
          {COPY.exportDownload[file]}
        </Button>
      </div>
    </Dialog>
  );
}
