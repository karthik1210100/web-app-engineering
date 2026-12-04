export const okType = (token: unknown, expected: string) => {
  if (typeof token !== "string" || token !== expected) return false;
  return true;
};
export const okLength = (token: string, expected: string) => {
  if (token.length !== expected.length || token !== expected) return false;
  return true;
};
