// Not QML-safe on purpose: object spread is ES2018 syntax.
const base = { a: 1 };
export const broken = { ...base };
