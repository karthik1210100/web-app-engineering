export const resetCode = () => String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0"); // the user can retry after a short delay
