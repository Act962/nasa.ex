import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { requirePaymentAccess } from "@/app/middlewares/payment-access";
import prisma from "@/lib/prisma";
import {
  loadSettledMovementsByAccount,
  withComputedBalance,
} from "@/features/payment/server/accounts/settled-movements";
import { toBankConnectionSummary } from "@/features/payment/server/bank-charges/connection-store";
import { bankConnectionShape } from "./bank-connections";
import { z } from "zod";

const accountShape = z.object({
  id: z.string(),
  organizationId: z.string(),
  name: z.string(),
  bankName: z.string().nullable(),
  bankCode: z.string().nullable(),
  agency: z.string().nullable(),
  account: z.string().nullable(),
  type: z.enum(["CHECKING", "SAVINGS", "CASH", "DIGITAL"]),
  balance: z.number(),
  isActive: z.boolean(),
  isDefault: z.boolean(),
  color: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  // Derivados dos lançamentos liquidados (spec 0023). `balance` continua sendo o
  // saldo inicial digitado, que alimenta a abertura da projeção.
  settledIn: z.number(),
  settledOut: z.number(),
  computedBalance: z.number(),
  // Conexão com a API do banco (spec 0130): só o resumo, nunca os segredos.
  bankConnection: bankConnectionShape.nullable().optional(),
});

export const listPaymentAccounts = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requirePaymentAccess("accounts", "view"))
  .route({ method: "GET", summary: "List payment bank accounts", tags: ["Payment"] })
  .input(z.object({}))
  .output(z.object({ accounts: z.array(accountShape) }))
  .handler(async ({ context, errors }) => {
    try {
      const [accounts, movements] = await Promise.all([
        prisma.paymentBankAccount.findMany({
          where: { organizationId: context.org.id, isActive: true },
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          include: { bankConnection: true },
        }),
        loadSettledMovementsByAccount(context.org.id),
      ]);
      return {
        accounts: accounts.map(({ bankConnection, ...account }) => ({
          ...withComputedBalance(account, movements),
          bankConnection: bankConnection ? toBankConnectionSummary(bankConnection) : null,
        })),
      };
    } catch (err) {
      console.error("[payment/accounts/listPaymentAccounts]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

// Contas para escolher num lançamento: só nome e tipo, nunca saldo (spec 0165, RF-3). Quem lança não precisa "ver contas".
export const listPaymentAccountOptions = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requirePaymentAccess("entries", "view"))
  .route({ method: "GET", summary: "List payment account options (no balances)", tags: ["Payment"] })
  .input(z.object({}))
  .output(
    z.object({
      accounts: z.array(z.object({ id: z.string(), name: z.string(), type: accountShape.shape.type, isDefault: z.boolean() })),
    }),
  )
  .handler(async ({ context }) => {
    const accounts = await prisma.paymentBankAccount.findMany({
      where: { organizationId: context.org.id, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: { id: true, name: true, type: true, isDefault: true },
    });
    return { accounts };
  });

export const createPaymentAccount = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requirePaymentAccess("accounts", "create"))
  .route({ method: "POST", summary: "Create payment bank account", tags: ["Payment"] })
  .input(z.object({
    name: z.string(),
    bankName: z.string().optional(),
    bankCode: z.string().optional(),
    agency: z.string().optional(),
    account: z.string().optional(),
    type: z.enum(["CHECKING", "SAVINGS", "CASH", "DIGITAL"]).default("CHECKING"),
    balance: z.number().default(0),
    color: z.string().optional(),
    isDefault: z.boolean().default(false),
  }))
  .output(z.object({ account: accountShape }))
  .handler(async ({ input, context, errors }) => {
    try {
      if (input.isDefault) {
        await prisma.paymentBankAccount.updateMany({
          where: { organizationId: context.org.id },
          data: { isDefault: false },
        });
      }
      const account = await prisma.paymentBankAccount.create({
        data: { ...input, organizationId: context.org.id },
      });
      return { account: withComputedBalance(account, {}) };
    } catch (err) {
      console.error("[payment/accounts/createPaymentAccount]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const updatePaymentAccount = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requirePaymentAccess("accounts", "edit"))
  .route({ method: "PATCH", summary: "Update payment bank account", tags: ["Payment"] })
  .input(z.object({
    id: z.string(),
    name: z.string().optional(),
    bankName: z.string().nullable().optional(),
    bankCode: z.string().nullable().optional(),
    agency: z.string().nullable().optional(),
    account: z.string().nullable().optional(),
    type: z.enum(["CHECKING", "SAVINGS", "CASH", "DIGITAL"]).optional(),
    balance: z.number().optional(),
    color: z.string().nullable().optional(),
    isDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
  }))
  .output(z.object({ account: accountShape }))
  .handler(async ({ input, context, errors }) => {
    const exists = await prisma.paymentBankAccount.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: { id: true },
    });
    if (!exists) throw errors.NOT_FOUND({ message: "Conta bancária não encontrada" });

    try {
      const { id, ...data } = input;
      if (data.isDefault) {
        await prisma.paymentBankAccount.updateMany({
          where: { organizationId: context.org.id },
          data: { isDefault: false },
        });
      }
      const account = await prisma.paymentBankAccount.update({
        where: { id },
        data,
      });
      const movements = await loadSettledMovementsByAccount(context.org.id);
      return { account: withComputedBalance(account, movements) };
    } catch (err) {
      console.error("[payment/accounts/update]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const deletePaymentAccount = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requirePaymentAccess("accounts", "delete"))
  .route({ method: "DELETE", summary: "Delete payment bank account", tags: ["Payment"] })
  .input(z.object({ id: z.string() }))
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    const exists = await prisma.paymentBankAccount.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: { id: true },
    });
    if (!exists) throw errors.NOT_FOUND({ message: "Conta bancária não encontrada" });

    try {
      await prisma.paymentBankAccount.update({
        where: { id: input.id },
        data: { isActive: false },
      });
      return { ok: true };
    } catch (err) {
      console.error("[payment/accounts/delete]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });
