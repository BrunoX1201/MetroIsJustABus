/** Base of the core-api domain errors (conventions.md "Errors"): the HTTP layer maps `code` to a status. */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
