"use client";

import { ActionButton, ActionRow } from "@forwend/ui-web";
import { ArrowDownLeft, FilePlus2, Link2, type LucideIcon, Send, ShoppingCart } from "lucide-react";
import { useRouter } from "next/navigation";
import { BalanceHero } from "@/features/balances/components/balance-hero";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import type { Balances } from "@/features/balances/types/balances";
import { BUSINESS_COPY as COPY } from "@/screens/dashboard/constants/business-copy";
import { APP_ROUTES } from "@/shared/config/routes";

export interface BalanceCardProps {
  profileId: string;
  balances: Balances | null;
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
  merchant: boolean;
  canBill: boolean;
  onReceive: () => void;
  onSend: (() => void) | null; // null: the role can't move money
}

export function BalanceCard({
  profileId,
  balances,
  failed,
  retrying,
  onRetry,
  merchant,
  canBill,
  onReceive,
  onSend,
}: BalanceCardProps) {
  const router = useRouter();
  const actions: readonly {
    label: string;
    short?: string;
    icon: LucideIcon;
    href?: string;
    primary?: boolean;
    wide?: boolean;
    onClick?: () => void;
  }[] = [
    ...(canBill
      ? [
          {
            label: COPY.newInvoice,
            short: COPY.invoiceShort,
            icon: FilePlus2,
            href: APP_ROUTES.newInvoice,
            primary: true,
          },
          { label: COPY.newLink, short: COPY.linkShort, icon: Link2, href: APP_ROUTES.newLink },
          ...(merchant
            ? [
                {
                  label: COPY.checkout,
                  icon: ShoppingCart,
                  href: APP_ROUTES.checkout,
                  wide: true, // a phone's four tiles leave it to the More sheet
                },
              ]
            : []),
        ]
      : []),
    { label: COPY.receive, icon: ArrowDownLeft, onClick: onReceive, primary: !canBill },
    ...(onSend ? [{ label: BALANCES_COPY.send, icon: Send, onClick: onSend }] : []),
  ];
  return (
    <BalanceHero
      profileId={profileId}
      balances={balances}
      failed={failed}
      retrying={retrying}
      onRetry={onRetry}
      pending={false}
      className="xl:min-h-72"
      actions={
        <ActionRow label={COPY.actions}>
          {actions.map((action) => (
            <ActionButton
              key={action.label}
              icon={action.icon}
              label={action.label}
              shortLabel={action.short}
              primary={action.primary}
              className={`leading-tight ${action.wide ? "phone:hidden" : ""}`}
              onClick={action.onClick ?? (() => router.push(action.href ?? APP_ROUTES.home))}
            />
          ))}
        </ActionRow>
      }
    />
  );
}
