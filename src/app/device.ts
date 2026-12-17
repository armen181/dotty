/** URL switches for development: `?sim=1` uses the simulated printer, `?lang=hy` forces a language. */
const params = () => new URLSearchParams(location.search);

export const useSimulatedPrinter = (): boolean => params().get("sim") === "1";

export const forcedLanguage = (): string | null => params().get("lang");
