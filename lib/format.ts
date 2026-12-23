const zone = "Asia/Dhaka";
export const taka = (n: number) => `৳${n.toLocaleString("en-US")}`;
export const day = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: zone });
export const dayTime = (d: Date | string) =>
  `${day(d)}, ${new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone })}`;

/** 5400 seconds is "1 h 30 min", 7200 is "2 hours". */
export function hours(seconds: number): string {
  const min = seconds > 0 && seconds < 60 ? 1 : Math.floor(seconds / 60);
  const h = Math.floor(min / 60), m = min % 60;
  if (h && !m) return h === 1 ? "1 hour" : `${h} hours`;
  return [h ? `${h} h` : "", m || !h ? `${m} min` : ""].filter(Boolean).join(" ");
}

/** Used time rounds up, so "used" and "left" always add up to the total. */
export const usedTime = (seconds: number) => hours(Math.ceil(seconds / 60) * 60);
