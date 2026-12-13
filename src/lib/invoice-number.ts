/** Trägt die Rechnung die zuletzt vergebene laufende Nummer? */
export const isLatestNumber = (number: string, counter: number) =>
  Number(number.match(/(\d+)$/)?.[1]) === counter;
