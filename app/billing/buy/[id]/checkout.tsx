"use client";
import { useState, useTransition } from "react";
import { METHOD_NAMES } from "../../../../lib/methods.ts";
import { taka } from "../../../../lib/format.ts";
import ActionForm from "../../../action-form.tsx";
import { buy, checkCoupon } from "../../../actions.ts";

type Props = { planId: number; price: number; numbers: Record<keyof typeof METHOD_NAMES, string>; support: string };

export default function Checkout({ planId, price, numbers, support }: Props) {
  const available = (Object.keys(METHOD_NAMES) as (keyof typeof METHOD_NAMES)[]).filter((m) => numbers[m]);
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState({ code: "", discount: 0, total: price });
  const [error, setError] = useState("");
  const [method, setMethod] = useState(available[0]);
  const [checking, start] = useTransition();

  const apply = () => start(async () => {
    const r = await checkCoupon(planId, code);
    setError(r.error ?? "");
    setApplied(r.error ? { code: "", discount: 0, total: price } : { code, discount: r.discount!, total: r.total! });
  });

  const { total } = applied;
  return (
    <>
      <form className="coupon" onSubmit={(e) => { e.preventDefault(); if (code.trim()) apply(); }}>
        <label>Coupon code (optional)<input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" maxLength={30} /></label>
        <button className="second" disabled={checking || !code.trim()}>{checking ? "Checking" : "Apply"}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <dl className="total" aria-live="polite">
        {applied.discount > 0 && <><dt>Price</dt><dd>{taka(price)}</dd><dt>Coupon {applied.code.trim().toUpperCase()}</dt><dd>-{taka(applied.discount)}</dd></>}
        <dt>To pay</dt><dd><b>{taka(total)}</b></dd>
      </dl>

      {total > 0 && !available.length ? (
        <p className="notice">Payments are not open yet. {support && `Contact ${support} to buy time.`}</p>
      ) : (
        <ActionForm key={applied.code} action={buy} submit={total > 0 ? "I have sent the money" : "Get it free"}>
          <input type="hidden" name="plan" value={planId} />
          <input type="hidden" name="coupon" value={applied.code} />
          <input type="hidden" name="total" value={total} />
          {total > 0 && <>
            <fieldset>
              <legend>1. Send the money</legend>
              <div className="choices">{available.map((m) => (
                <label key={m}><input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} />{METHOD_NAMES[m]}</label>
              ))}</div>
              <p>Send <b>{taka(total)}</b> with {METHOD_NAMES[method]} Send Money to</p>
              <p className="number">{numbers[method]}</p>
            </fieldset>
            <fieldset>
              <legend>2. Tell us about the payment</legend>
              <label>Number you paid from<input name="sender" inputMode="tel" placeholder="01XXXXXXXXX" required /></label>
              <label>Transaction ID (TrxID)<input name="trx" autoCapitalize="characters" autoComplete="off" required /><small>It is in the message you get after paying.</small></label>
            </fieldset>
          </>}
        </ActionForm>
      )}
    </>
  );
}
