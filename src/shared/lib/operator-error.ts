/**
 * An error whose message is written by this codebase for an operator and contains no data: no
 * user input, query, parameter, credential or connection string. `describeError` logs the message
 * of these errors only, so never build one from another error's message.
 */
export class OperatorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperatorError";
  }
}
