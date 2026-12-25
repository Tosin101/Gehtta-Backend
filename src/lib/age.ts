export const MINIMUM_AGE = 18;

/** Age in whole years, counted by birthday. Uses UTC because birthdays are stored as UTC midnight. */
export function ageOn(dateOfBirth: Date, on: Date = new Date()): number {
  const years = on.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const hadBirthday =
    on.getUTCMonth() > dateOfBirth.getUTCMonth() ||
    (on.getUTCMonth() === dateOfBirth.getUTCMonth() && on.getUTCDate() >= dateOfBirth.getUTCDate());
  return hadBirthday ? years : years - 1;
}

export function isAdult(dateOfBirth: Date): boolean {
  return ageOn(dateOfBirth) >= MINIMUM_AGE;
}
