"use client";

import type { ReactNode } from "react";
import { CheckIcon, UsersIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { formatSocialChannelLabel } from "../lib/social-channel-badge";

export interface InstagramAccountOption {
  id: string;
  handle: string | null;
  displayName: string | null;
  status: string;
}

const ACCOUNT_COLORS = [
  "bg-pink-500/20 text-pink-600 dark:text-pink-300",
  "bg-violet-500/20 text-violet-600 dark:text-violet-300",
  "bg-amber-500/20 text-amber-700 dark:text-amber-300",
  "bg-teal-500/20 text-teal-700 dark:text-teal-300",
  "bg-sky-500/20 text-sky-700 dark:text-sky-300",
];

/** Cor fixa por conta, para a mesma conta ter a mesma cor no menu e no ícone. */
function accountColorClass(accountId: string): string {
  let hash = 0;
  for (const character of accountId) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return ACCOUNT_COLORS[hash % ACCOUNT_COLORS.length];
}

function accountInitial(account: InstagramAccountOption): string {
  return formatSocialChannelLabel(account).replace(/^@/, "").charAt(0).toUpperCase() || "I";
}

export function InstagramAccountAvatar({ account, className }: { account: InstagramAccountOption; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold",
        accountColorClass(account.id),
        className,
      )}
    >
      {accountInitial(account)}
    </span>
  );
}

interface InstagramAccountMenuProps {
  accounts: InstagramAccountOption[];
  selectedAccountId: string | null;
  /** Instagram já é o canal filtrado: o menu oferece também voltar a todos os canais. */
  isChannelActive: boolean;
  /** Sem resposta por conta e no Instagram inteiro. */
  unansweredByAccount: Record<string, number>;
  unansweredTotal: number;
  onSelectAccount: (accountId: string | null) => void;
  onClearChannel: () => void;
  children: ReactNode;
}

/** Clique no ícone do Instagram abre as contas da empresa (spec 0179, RF-7). */
export function InstagramAccountMenu({
  accounts,
  selectedAccountId,
  isChannelActive,
  unansweredByAccount,
  unansweredTotal,
  onSelectAccount,
  onClearChannel,
  children,
}: InstagramAccountMenuProps) {
  const options = [
    { id: null, label: "Todas as contas", count: unansweredTotal, account: null, isInactive: false },
    ...accounts.map((account) => ({
      id: account.id,
      label: formatSocialChannelLabel(account),
      count: unansweredByAccount[account.id] ?? 0,
      account,
      isInactive: account.status !== "ACTIVE",
    })),
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Contas do Instagram</DropdownMenuLabel>
        {options.map((option) => {
          const isSelected = isChannelActive && option.id === selectedAccountId;
          return (
            <DropdownMenuItem
              key={option.id ?? "all"}
              onSelect={() => onSelectAccount(option.id)}
              className={cn("gap-2", isSelected && "bg-accent")}
              title={option.isInactive ? "Conta desativada ou precisando reconectar" : undefined}
            >
              {option.account ? (
                <InstagramAccountAvatar account={option.account} className="size-6 text-[11px]" />
              ) : (
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <UsersIcon className="size-3.5" />
                </span>
              )}
              <span className={cn("min-w-0 flex-1 truncate text-sm", option.isInactive && "text-muted-foreground")}>
                {option.label}
              </span>
              {option.count > 0 && (
                <span
                  className="rounded-full bg-destructive px-1.5 text-[10px] font-semibold leading-4 text-white"
                  title={`${option.count} sem resposta`}
                >
                  {option.count > 99 ? "99+" : option.count}
                </span>
              )}
              <CheckIcon className={cn("size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")} />
            </DropdownMenuItem>
          );
        })}
        {isChannelActive && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onClearChannel} className="text-sm text-muted-foreground">
              Ver todos os canais
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
