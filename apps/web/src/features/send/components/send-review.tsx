"use client";

import {
  Button,
  Checkbox,
  HoldButton,
  NOTICE_TONES,
  Notice,
  TruncatedAddress,
} from "@forwend/ui-web";
import type { CSSProperties, ReactNode } from "react";
import { TWO_STEP_COPY } from "@/features/auth/constants/auth-copy";
import { useWalletMfa } from "@/features/auth/hooks/use-wallet-mfa";
import { profileLabel } from "@/features/profiles/lib/profile";
import type { Profile } from "@/features/profiles/types/profile";
import { SEND_MODES, SEND_WARNINGS } from "@/features/send/constants/send";
import { SEND_COPY } from "@/features/send/constants/send-copy";
import { feeLabel, feeShown } from "@/features/send/lib/send";
import type { Recipient, Send, SendMode, SendOption } from "@/features/send/types/send";
import { PHONE_FIGURE } from "@/shared/constants/phone-figure";
import { chainName } from "@/shared/lib/chains";
import { amountText, exactAmount } from "@/shared/lib/money";

export interface SendReviewProps {
  mode: SendMode;
  send: Send;
  option: SendOption;
  from: Profile;
  recipient: Recipient;
  checked: boolean;
  onChecked: (checked: boolean) => void;
  working: boolean;
  error: string | null;
  canSign: boolean;
  onHold: () => void;
}

// The only screen read before signing (Privy shows none): every value is the server's send.
export function SendReview({
  mode,
  send,
  option,
  from,
  recipient,
  checked,
  onChecked,
  working,
  error,
  canSign,
  onHold,
}: SendReviewProps) {
  const units = BigInt(send.amount);
  const amount = exactAmount(units, option.decimals);
  const needsCheck = send.warnings.length > 0;
  const mfa = useWalletMfa();
  const fee = BigInt(send.networkFee.amount);
  const label =
    mode === SEND_MODES.transfer
      ? SEND_COPY.transferAmount(`${amount} ${option.symbol}`)
      : SEND_COPY.sendAmount(`${amount} ${option.symbol}`);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-1 py-2 text-center">
        <p
          style={{ "--chars": amount.length } as CSSProperties}
          className={`text-4xl font-medium tracking-tight text-ink tabular-nums ${PHONE_FIGURE}`}
        >
          {amount} <span className="text-2xl text-muted phone:text-base">{option.symbol}</span>
        </p>
      </div>
      <dl className="divide-y divide-line rounded-md border border-line text-sm phone:-mx-4 phone:border-0 phone:text-base">
        <Row term={SEND_COPY.from}>
          <span className="block text-ink">{profileLabel(from)}</span>
          <TruncatedAddress
            address={send.from}
            mono={false}
            className="text-xs text-muted phone:text-sm"
          />
        </Row>
        <Row term={SEND_COPY.to}>
          <span className="block text-ink">
            {"profile" in recipient ? profileLabel(recipient.profile) : SEND_COPY.anotherWallet}
          </span>
          <TruncatedAddress
            address={send.to}
            mono={false}
            className="text-xs text-muted phone:text-sm"
          />
        </Row>
        <Row term={SEND_COPY.network}>{chainName(send.chainId)}</Row>
        <Row term={SEND_COPY.networkFee}>
          <span className="tabular-nums">{feeLabel(fee, option)}</span>
        </Row>
        {fee === 0n ? null : (
          <Row term={SEND_COPY.total}>
            <span className="font-medium tabular-nums">
              {SEND_COPY.approx(amountText(units + feeShown(fee, option.decimals), option))}
            </span>
          </Row>
        )}
      </dl>
      {send.warnings.includes(SEND_WARNINGS.contract) ? (
        <Notice tone={NOTICE_TONES.danger}>{SEND_COPY.contract}</Notice>
      ) : null}
      {send.warnings.includes(SEND_WARNINGS.newRecipient) ? (
        <Notice>{SEND_COPY.newRecipient}</Notice>
      ) : null}
      {needsCheck ? (
        <Checkbox
          label={SEND_COPY.checked}
          checked={checked}
          onChange={(e) => onChecked(e.target.checked)}
        />
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {mfa.needed ? (
        <Button className="w-full phone:h-14" disabled={needsCheck && !checked} onClick={onHold}>
          {TWO_STEP_COPY.setUp}
        </Button>
      ) : (
        <HoldButton
          className="w-full phone:h-14"
          disabled={!canSign || (needsCheck && !checked)}
          loading={working || !canSign}
          onHold={onHold}
        >
          {label}
        </HoldButton>
      )}
      {mfa.needed || !canSign ? (
        <p className="-mt-3 text-center text-xs text-balance text-muted">
          {mfa.needed ? SEND_COPY.setUpMfa : SEND_COPY.walletLoading}
        </p>
      ) : null}
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <dt className="shrink-0 text-muted">{term}</dt>
      <dd className="min-w-0 text-right text-ink">{children}</dd>
    </div>
  );
}
