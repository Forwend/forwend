"use client";

import { ActionButton, ActionRow, Tooltip } from "@forwend/ui-web";
import { ArrowLeftRight, HandCoins, Landmark, type LucideIcon, QrCode, Send } from "lucide-react";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";

export interface MoneyActionsProps {
  onReceive: () => void;
  onRequest: () => void;
  onSend: (() => void) | null;
  onTransfer: (() => void) | null;
}

export function MoneyActions({ onReceive, onRequest, onSend, onTransfer }: MoneyActionsProps) {
  const actions: readonly {
    label: string;
    icon: LucideIcon;
    soon?: string;
    primary?: boolean;
    onClick?: () => void;
  }[] = [
    { label: BALANCES_COPY.receive, icon: QrCode, onClick: onReceive, primary: true },
    { label: BALANCES_COPY.request, icon: HandCoins, onClick: onRequest },
    ...(onSend ? [{ label: BALANCES_COPY.send, icon: Send, onClick: onSend }] : []),
    ...(onTransfer
      ? [{ label: BALANCES_COPY.transfer, icon: ArrowLeftRight, onClick: onTransfer }]
      : []),
    { label: BALANCES_COPY.withdraw, icon: Landmark, soon: BALANCES_COPY.withdrawSoon },
  ];
  return (
    <ActionRow label={BALANCES_COPY.actions}>
      {actions.map(({ label, icon, soon, primary, onClick }) =>
        soon ? (
          <Tooltip key={label} content={BALANCES_COPY.comingSoon}>
            <ActionButton icon={icon} label={label} disabledReason={soon} />
          </Tooltip>
        ) : (
          <ActionButton key={label} icon={icon} label={label} primary={primary} onClick={onClick} />
        ),
      )}
    </ActionRow>
  );
}
