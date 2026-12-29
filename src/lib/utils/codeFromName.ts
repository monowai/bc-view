/** A code for something the user names: "Main Savings" is MAIN-SAVINGS; `fallback` when no letter or digit is left. */
export const codeFromName = (name: string, fallback: string): string =>
  name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || fallback
