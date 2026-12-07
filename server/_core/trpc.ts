import { NOT_ADMIN_ERR_MSG, PASSWORD_RECOVERY_OPERATOR_EMAIL, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { hashToken } from "./auth";

const t = initTRPC.context<TrpcContext>().create({ transformer: superjson });
export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async ({ ctx, next, type }) => {
  if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  if (type === "mutation") {
    const csrf = ctx.req.get("x-csrf-token") ?? "";
    if (!ctx.csrfHash || !csrf || hashToken(csrf) !== ctx.csrfHash) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Validação de segurança falhou. Atualize a página e tente novamente." });
    }
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const protectedProcedure = t.procedure.use(requireUser);
export const recoveryOperatorProcedure = protectedProcedure.use(t.middleware(async ({ ctx, next }) => {
  if (!ctx.user || ctx.user.email?.trim().toLowerCase() !== PASSWORD_RECOVERY_OPERATOR_EMAIL) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Esta ferramenta é exclusiva da conta de recuperação." });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
}));
export const adminProcedure = t.procedure.use(t.middleware(async ({ ctx, next, type }) => {
  if (!ctx.user || ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
  if (type === "mutation") {
    const csrf = ctx.req.get("x-csrf-token") ?? "";
    if (!ctx.csrfHash || !csrf || hashToken(csrf) !== ctx.csrfHash) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Validação de segurança falhou. Atualize a página e tente novamente." });
    }
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
}));
