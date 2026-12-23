"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { act, field, type FormResult } from "../lib/act.ts";
import * as auth from "../lib/auth.ts";
import { cancelOrder, createOrder, quote } from "../lib/billing.ts";
import { clientIp, requireUser, startSession, stopSession } from "../lib/session.ts";

// Passwords are read without trimming.
const secret = (form: FormData, name: string) => String(form.get(name) ?? "");
const WAIT = "Too many tries. Wait 15 minutes and try again.";

export async function signup(_: FormResult, form: FormData) {
  return act(async () => {
    await auth.limit("signup", await clientIp(), 40, 24 * 60, "Too many new accounts from this connection today. Try again tomorrow.");
    const id = await auth.createUser({ name: field(form, "name"), email: field(form, "email"), password: secret(form, "password") });
    await startSession(id);
    redirect("/app");
  });
}

export async function login(_: FormResult, form: FormData) {
  return act(async () => {
    const ip = await clientIp(), email = auth.normalizeEmail(field(form, "email"));
    await auth.limit("login-ip", ip, 60, 15, WAIT);
    await auth.limit("login", `${ip} ${email}`, 10, 15, WAIT);
    await startSession(await auth.checkLogin(email, secret(form, "password")));
    redirect("/app");
  });
}

export async function logout() {
  await stopSession();
  redirect("/");
}

export async function resetPassword(_: FormResult, form: FormData) {
  return act(async () => {
    await auth.limit("reset", await clientIp(), 20, 15, WAIT);
    await auth.useReset(secret(form, "token"), secret(form, "password"));
    redirect("/login?reset=1");
  });
}

export async function changePassword(_: FormResult, form: FormData) {
  return act(async () => {
    const user = await requireUser();
    await auth.limit("password", user.id, 10, 15, WAIT);
    await auth.changePassword(user.id, secret(form, "current"), secret(form, "password"));
    await startSession(user.id);
    revalidatePath("/account");
    return "Password saved. Other devices were logged out.";
  });
}

export async function checkCoupon(planId: number, code: string): Promise<{ error?: string; discount?: number; total?: number }> {
  const user = await requireUser();
  let result = {};
  const { error } = await act(async () => {
    await auth.limit("coupon", user.id, 20, 60, "Too many coupon tries. Wait an hour and try again.");
    const q = await quote(user.id, Number(planId), String(code));
    result = { discount: q.discount, total: q.total };
  });
  return error ? { error } : result;
}

export async function buy(_: FormResult, form: FormData) {
  return act(async () => {
    const user = await requireUser();
    const order = await createOrder(user.id, {
      planId: Number(field(form, "plan")), coupon: field(form, "coupon"), expectedTotal: Number(field(form, "total")),
      method: field(form, "method"), sender: field(form, "sender"), trxId: field(form, "trx"),
    });
    redirect(`/billing?order=${order.status}`);
  });
}

export async function cancel(_: FormResult, form: FormData) {
  return act(async () => {
    const user = await requireUser();
    await cancelOrder(Number(field(form, "id")), user.id);
    revalidatePath("/billing");
  });
}
