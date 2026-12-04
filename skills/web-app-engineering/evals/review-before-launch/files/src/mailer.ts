export type Mailer = { send(to: string, subject: string, text: string): Promise<void> };

/** Development mailer: prints the message. Production swaps in the provider's client. */
export const consoleMailer: Mailer = {
  async send(to, subject, text) {
    console.info(`[mail] to=${to} subject=${JSON.stringify(subject)}\n${text}`);
  },
};
