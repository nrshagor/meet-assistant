export const METHOD_NAMES = { bkash: "bKash", nagad: "Nagad" } as const;
export type Method = keyof typeof METHOD_NAMES;
